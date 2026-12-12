import {
  COLORS,
  addToMeld,
  discardTile,
  drawFromStock,
  finishEmptyStock,
  getMeldKind,
  isCanasta,
  isPureMeld,
  isWild,
  keepOpeningDraw,
  layMeld,
  takeDiscardPile,
  tilePoints,
  GameRuleError,
  type GameState,
  type Meld,
  type Tile,
} from './game.js';
import { logGameDebug, summarizeGameState } from './diagnostics.js';
import { DEFAULT_AI_PREFERENCES, type AiPreferences } from './aiProfiles.js';

const MAX_DISCARD_TILES_TO_EVALUATE = 20;
const MAX_MELD_CANDIDATE_SIZE = 4;
const RUN_SEQUENCE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];
const MAX_DISCARD_MELD_SIZE = RUN_SEQUENCE_VALUES.length;
const MAX_DISCARD_EVALUATION_NODES = 1200;
const MAX_DISCARD_BASELINE_EVALUATION_NODES = MAX_DISCARD_EVALUATION_NODES / 3;
const MAX_DISCARD_PLAN_ANCHORS = 24;
const MAX_LARGE_HAND_MELD_SEARCH_NODES = 500;
const MAX_RETAINED_MELD_SEARCH_NODES = 100;
const MAX_LARGE_HAND_COMPLETION_SEARCH_NODES = 500;
const LARGE_HAND_MELD_THRESHOLD = 18;
const MELD_VALUE_PER_TILE = 10;
const MELD_WILD_TILE_PENALTY = 12;
const UNUSED_DISCARD_TILE_PENALTY = 4;
const MIN_DISCARD_MELD_VALUE = 15;
const MIN_DISCARD_MELD_ADVANTAGE = 5;
const MIN_DISCARD_PLAN_ADVANTAGE = 20;
const DISCARD_TILE_PICKUP_COST = 6;
const UNUSED_DISCARD_TILE_ADDITIONAL_PENALTY = 4;
const RELEASED_JOKER_VALUE = 50;
const DISCARD_JOKER_VALUE = 50;
const DISCARD_WILD_TWO_VALUE = 20;
const MIN_DISCARD_WILD_GAIN = 12;
const UNSUPPORTED_DISCARD_TILE_PENALTY = 10;
const WEAKLY_SUPPORTED_DISCARD_TILE_PENALTY = 6;
const SUPPORTED_DISCARD_TILE_PENALTY = 3;
const UNUSED_DISCARD_JOKER_VALUE = 18;
const UNUSED_DISCARD_TWO_VALUE = 8;
const MAX_MELD_EXTENSION_PLAN_SEARCH_NODES = 512;

type MeldExtensionPlan = {
  meldId: string;
  kind: Meld['kind'];
  tileIds: string[];
  targetSize: number;
  isCanasta: boolean;
  isPure: boolean;
  closesRound: boolean;
};

type MeldPlanSearchBudget = {
  remaining: number;
  limit: number;
  type: string;
  method: string;
  exhaustionReported: boolean;
};

type MeldKindCacheStats = {
  hits: number;
  misses: number;
};

type SequenceCacheStats = {
  hits: number;
  misses: number;
};

let activeMeldKindCache: Map<string, ReturnType<typeof getMeldKind>> | null = null;
let activeMeldKindCacheStats: MeldKindCacheStats | null = null;
let activeCloseSequenceCache: Map<string, boolean> | null = null;
let activeTakeDeadSequenceCache: Map<string, boolean> | null = null;
let activeCloseSequenceCacheStats: SequenceCacheStats | null = null;
let activeTakeDeadSequenceCacheStats: SequenceCacheStats | null = null;
let activeMeldHandCache: Map<string, boolean> | null = null;
let activeMeldSequenceStateCache: Map<string, boolean> | null = null;

function getCachedMeldKind(tiles: Tile[]): ReturnType<typeof getMeldKind> {
  const key = [...tiles.map((tile) => tile.id)].sort().join('|');
  if (activeMeldKindCache) {
    const cached = activeMeldKindCache.get(key);
    if (cached !== undefined) {
      if (activeMeldKindCacheStats) activeMeldKindCacheStats.hits += 1;
      return cached;
    }
  }
  const kind = getMeldKind(tiles);
  if (activeMeldKindCache) {
    activeMeldKindCache.set(key, kind);
    if (activeMeldKindCacheStats) activeMeldKindCacheStats.misses += 1;
  }
  return kind;
}

function consumeMeldSearchNode(budget?: MeldPlanSearchBudget): boolean {
  if (!budget) return true;
  if (budget.remaining <= 0) {
    reportBudgetExhaustion(budget);
    return false;
  }
  budget.remaining -= 1;
  return true;
}

function createMeldPlanSearchBudget(limit: number, type: string, method: string): MeldPlanSearchBudget {
  return { remaining: limit, limit, type, method, exhaustionReported: false };
}

function reportBudgetExhaustion(budget: MeldPlanSearchBudget): void {
  if (budget.exhaustionReported) return;
  budget.exhaustionReported = true;
  logGameDebug('computer:budget-exhausted', {
    budgetType: budget.type,
    method: budget.method,
    limit: budget.limit,
  });
}

function isNaturalMeld(tiles: Tile[]): boolean {
  return !tiles.some(isWild);
}

function hasCheaperAlternativeRun(meld: Meld, availableTiles: Tile[]): boolean {
  if (meld.kind !== 'run' || !meld.tiles.some(isWild)) return false;
  const meldTileIds = new Set(meld.tiles.map((tile) => tile.id));
  const meldWildIds = new Set(meld.tiles.filter(isWild).map((tile) => tile.id));
  const wildCost = (tiles: Tile[]) => {
    const runColor = tiles.find((tile) => tile.kind === 'number' && tile.value !== 2)?.color;
    return tiles.filter(isWild).reduce((cost, tile) =>
      cost + tilePoints(tile) + (tile.value === 2 && tile.color !== runColor ? 1 : 0), 0);
  };
  const candidateWildCost = wildCost(meld.tiles);
  const isBetterAlternative = (tiles: Tile[]) =>
    tiles.filter((tile) => meldTileIds.has(tile.id)).length >= 2
    && [...meldWildIds].some((id) => !tiles.some((tile) => tile.id === id))
    && getMeldKind(tiles) === 'run'
    && wildCost(tiles) < candidateWildCost;

  for (const wild of meld.tiles.filter(isWild)) {
    const withoutWild = meld.tiles.filter((tile) => tile.id !== wild.id);
    if (getMeldKind(withoutWild) === 'run' && wildCost(withoutWild) < candidateWildCost) return true;
  }

  for (let first = 0; first < availableTiles.length - 2; first += 1) {
    for (let second = first + 1; second < availableTiles.length - 1; second += 1) {
      for (let third = second + 1; third < availableTiles.length; third += 1) {
        const tiles = [availableTiles[first], availableTiles[second], availableTiles[third]];
        if (isBetterAlternative(tiles)) return true;
      }
    }
  }
  return false;
}

function isShortRunWithMultipleWilds(meld: Pick<Meld, 'kind' | 'tiles'>): boolean {
  return meld.kind === 'run'
    && meld.tiles.length <= 4
    && meld.tiles.filter(isWild).length > 1;
}

function getCentralRunMeld(tiles: Tile[]): Tile[] {
  if (tiles.length < 5 || tiles.length > 6 || getCachedMeldKind(tiles) !== 'run') return tiles;
  const ordered = [...tiles].sort((a, b) => a.value - b.value);
  const centralLength = tiles.length - 2;
  const start = Math.floor((ordered.length - centralLength) / 2);
  return ordered.slice(start, start + centralLength);
}

type DiscardMeldCandidate = {
  mask: bigint;
  tileIds: string[];
  value: number;
  usesDiscard: boolean;
  usesHand: boolean;
};

function isBetterMeldExtensionPlan(
  candidate: MeldExtensionPlan,
  current: MeldExtensionPlan | null,
): boolean {
  if (!current) return true;
  if (candidate.closesRound !== current.closesRound) return candidate.closesRound;
  if (candidate.isCanasta !== current.isCanasta) return candidate.isCanasta;
  if (candidate.isCanasta && candidate.isPure !== current.isPure) return candidate.isPure;
  if (candidate.targetSize !== current.targetSize) return candidate.targetSize > current.targetSize;
  if (candidate.kind !== current.kind) return candidate.kind === 'run';
  return candidate.tileIds.length < current.tileIds.length;
}

function canStillFormMeld(selected: Tile[], candidate: Tile): boolean {
  let legValue: number | null = null;
  let legHasNatural = false;
  let legWilds = 0;
  let legIsPossible = true;
  let runColor: Tile['color'] | undefined;
  let runIsPossible = selected.length + 1 <= RUN_SEQUENCE_VALUES.length;
  let runValues = 0;
  let runOnes = 0;
  let twos = 0;
  let coloredTwos = 0;
  let jokers = 0;
  const tiles = [candidate, ...selected];

  for (const tile of tiles) {
    if (tile.kind === 'joker') {
      legWilds += 1;
      jokers += 1;
      continue;
    }

    if (tile.value === 2) {
      twos += 1;
      if (tile.color !== null) coloredTwos += 1;
      continue;
    }

    if (tile.color === null || tile.value < 1 || tile.value > 13) {
      legIsPossible = false;
      runIsPossible = false;
      return false;
    }

    if (legValue === null) {
      legValue = tile.value;
    } else if (legValue !== tile.value) {
      legIsPossible = false;
    }
    legHasNatural = true;

    if (runColor === undefined) {
      runColor = tile.color;
    } else if (runColor !== tile.color) {
      runIsPossible = false;
    }
    if (tile.value === 1) {
      runOnes += 1;
      if (runOnes > 2) runIsPossible = false;
    } else {
      const valueBit = 1 << tile.value;
      if ((runValues & valueBit) !== 0) runIsPossible = false;
      runValues |= valueBit;
    }
    if (!legIsPossible && !runIsPossible) return false;
  }

  legWilds += legHasNatural ? twos : twos - coloredTwos;
  legIsPossible = legIsPossible && legWilds <= 1;
  if (!legHasNatural && jokers > 1) legIsPossible = false;

  const naturalTwoCount = runColor === undefined
    ? Number(coloredTwos > 0)
    : Number(tiles.some((tile) =>
      tile.kind === 'number' && tile.value === 2 && tile.color === runColor));
  runIsPossible = runIsPossible && jokers + twos - naturalTwoCount <= 1;

  return legIsPossible || runIsPossible;
}

function canMeldHandCompletely(
  hand: Tile[],
  requireCanasta = false,
  budget?: MeldPlanSearchBudget,
): boolean {
  const handCacheKey = `${requireCanasta ? 1 : 0}|${hand.map((tile) => tile.id).sort().join(',')}`;
  if (activeMeldHandCache) {
    const cached = activeMeldHandCache.get(handCacheKey);
    if (cached !== undefined) return cached;
  }
  if (hand.length === 0) {
    const result = !requireCanasta;
    activeMeldHandCache?.set(handCacheKey, result);
    return result;
  }
  if (hand.length === 3 && !requireCanasta) {
    const result = getCachedMeldKind(hand) !== null;
    activeMeldHandCache?.set(handCacheKey, result);
    return result;
  }
  if (requireCanasta && !canFormCanastaFromHand(hand)) {
    activeMeldHandCache?.set(handCacheKey, false);
    return false;
  }

  const tileMasks = hand.map((_, index) => 1n << BigInt(index));
  const meldKinds = new Map<bigint, ReturnType<typeof getMeldKind>>();
  const meldSupport = hand.map(() => 0);
  for (let first = 0; first < hand.length - 2; first += 1) {
    for (let second = first + 1; second < hand.length - 1; second += 1) {
      for (let third = second + 1; third < hand.length; third += 1) {
        if (!consumeMeldSearchNode(budget)) return false;
        const tiles = [hand[first], hand[second], hand[third]];
        if (!canStillFormMeld(tiles.slice(0, 2), tiles[2])) continue;
        const kind = getCachedMeldKind(tiles);
        const mask = tileMasks[first] | tileMasks[second] | tileMasks[third];
        meldKinds.set(mask, kind);
        if (kind) {
          meldSupport[first] += 1;
          meldSupport[second] += 1;
          meldSupport[third] += 1;
        }
      }
    }
  }
  if (meldSupport.some((count) => count === 0)) {
    if (!budget || budget.remaining > 0) activeMeldHandCache?.set(handCacheKey, false);
    return false;
  }

  const results = new Map<string, boolean>();
  const canMeldRemaining = (remainingMask: bigint, hasCanasta: boolean): boolean => {
    if (remainingMask === 0n) return !requireCanasta || hasCanasta;
    if (!consumeMeldSearchNode(budget)) return false;
    const key = `${hasCanasta ? 1 : 0}|${remainingMask}`;
    const cached = results.get(key);
    if (cached !== undefined) return cached;

    let anchorIndex = -1;
    let anchorSupport = Number.POSITIVE_INFINITY;
    for (let index = 0; index < hand.length; index += 1) {
      if ((remainingMask & tileMasks[index]) === 0n) continue;
      if (meldSupport[index] < anchorSupport) {
        anchorIndex = index;
        anchorSupport = meldSupport[index];
      }
    }

    const selected = [hand[anchorIndex]];
    const search = (start: number, selectedMask: bigint): boolean => {
      if (!consumeMeldSearchNode(budget)) return false;
      if (selected.length >= 3) {
        let kind: ReturnType<typeof getMeldKind>;
        if (meldKinds.has(selectedMask)) {
          kind = meldKinds.get(selectedMask) ?? null;
        } else {
          kind = getCachedMeldKind(selected);
          meldKinds.set(selectedMask, kind);
        }
        if (
          kind &&
          canMeldRemaining(
            remainingMask ^ selectedMask,
            hasCanasta || selected.length >= 7,
          )
        ) return true;
      }
      for (let index = start; index < hand.length; index += 1) {
        if (index === anchorIndex || (remainingMask & tileMasks[index]) === 0n) continue;
        const tile = hand[index];
        if (!canStillFormMeld(selected, tile)) continue;
        selected.push(tile);
        const canFinish = search(index + 1, selectedMask | tileMasks[index]);
        selected.pop();
        if (canFinish) return true;
      }
      return false;
    };

    const canFinish = search(0, tileMasks[anchorIndex]);
    results.set(key, canFinish);
    return canFinish;
  };

  const result = canMeldRemaining((1n << BigInt(hand.length)) - 1n, false);
  if (result || !budget || budget.remaining > 0) activeMeldHandCache?.set(handCacheKey, result);
  return result;
}

function canFormCanastaFromHand(hand: Tile[]): boolean {
  const naturalCountByValue = new Map<number, number>();
  const naturalValuesByColor = new Map<Exclude<Tile['color'], null>, Set<number>>();
  let jokerCount = 0;
  let wildTwoCount = 0;
  let uncoloredTwoCount = 0;
  for (const tile of hand) {
    if (tile.kind === 'joker') {
      jokerCount += 1;
      continue;
    }
    if (tile.value === 2) {
      wildTwoCount += 1;
      if (tile.color === null) uncoloredTwoCount += 1;
    }
    if (tile.color === null) continue;
    naturalCountByValue.set(tile.value, (naturalCountByValue.get(tile.value) ?? 0) + 1);
    let values = naturalValuesByColor.get(tile.color);
    if (!values) {
      values = new Set();
      naturalValuesByColor.set(tile.color, values);
    }
    values.add(tile.value);
  }

  for (let value = 1; value <= 13; value += 1) {
    const naturalCount = naturalCountByValue.get(value) ?? 0;
    const wildCount = jokerCount + (value === 2 ? uncoloredTwoCount : wildTwoCount);
    if (naturalCount >= 7 || (naturalCount >= 6 && wildCount > 0)) return true;
  }

  for (const color of COLORS) {
    const naturalValues = naturalValuesByColor.get(color);
    for (let start = 0; start <= RUN_SEQUENCE_VALUES.length - 7; start += 1) {
      const positions = RUN_SEQUENCE_VALUES.slice(start, start + 7);
      let missing = 0;
      for (const value of positions) {
        if (!naturalValues?.has(value)) {
          missing += 1;
        }
      }
      if (missing > 1) continue;

      const naturalTwoCount = Number(positions.includes(2) && naturalValues?.has(2) === true);
      const wildCount = jokerCount + wildTwoCount - naturalTwoCount;
      if (missing === 0 || wildCount > 0) return true;
    }
  }
  return false;
}

export function findBestMeld(
  hand: Tile[],
  isAllowed: (tiles: Tile[]) => boolean = () => true,
  preferences: AiPreferences = DEFAULT_AI_PREFERENCES,
  budget?: MeldPlanSearchBudget,
): Tile[] | null {
  let best: Tile[] | null = null;
  let bestValue = 0;
  let bestIsPure = false;
  const selected: Tile[] = [];
  const search = (start: number) => {
    if (!consumeMeldSearchNode(budget)) return;
    if (selected.length >= 3) {
      const kind = getCachedMeldKind(selected);
      if (kind && isAllowed(selected)) {
        const preferenceBonus = preferences.preferredMeldKind === 'none' || kind === preferences.preferredMeldKind
          ? preferences.meldKindPreferenceBonus
          : 0;
        const value = selected.length * 10 + (selected.length >= 7 ? 100 : 0) + preferenceBonus;
        const isPure = isPureMeld({ id: 'candidate', kind, tiles: selected, team: 0 });
        if (value > bestValue || (value === bestValue && isPure && !bestIsPure)) {
          best = [...selected];
          bestValue = value;
          bestIsPure = isPure;
        }
      }
    }
    if (selected.length === hand.length) return;
    for (let index = start; index < hand.length; index += 1) {
      if (!canStillFormMeld(selected, hand[index])) continue;
      selected.push(hand[index]);
      search(index + 1);
      selected.pop();
    }
  };
  search(0);
  return best;
}

function findMeldToRetain(
  hand: Tile[],
  isValidMeld: (tiles: Tile[]) => boolean,
  isAllowedToLay: (tiles: Tile[]) => boolean,
  preferences: AiPreferences,
  budget?: MeldPlanSearchBudget,
): Tile[] | null {
  let best: Tile[] | null = null;
  let bestValue = 0;
  const selected: Tile[] = [];
  const search = (start: number) => {
    if (selected.length >= 5 && getCachedMeldKind(selected) && isValidMeld(selected)) {
      const retainedIds = new Set(selected.map((tile) => tile.id));
      const otherMeld = findBestMeld(
        hand.filter((tile) => !retainedIds.has(tile.id)),
        isAllowedToLay,
        preferences,
        budget,
      );
      if (otherMeld) {
        const kind = getCachedMeldKind(selected);
        const preferenceBonus = preferences.preferredMeldKind === 'none' || kind === preferences.preferredMeldKind
          ? preferences.meldKindPreferenceBonus
          : 0;
        const value = selected.length * 10 + (selected.length >= 7 ? 100 : 0) + preferenceBonus;
        if (value > bestValue) {
          best = [...selected];
          bestValue = value;
        }
      }
    }
    for (let index = start; index < hand.length; index += 1) {
      if (budget && budget.remaining <= 0) {
        reportBudgetExhaustion(budget);
        return;
      }
      if (!canStillFormMeld(selected, hand[index])) continue;
      selected.push(hand[index]);
      if (budget) budget.remaining -= 1;
      search(index + 1);
      selected.pop();
    }
  };
  search(0);
  return best;
}

type ChooseDiscardOptions = {
  opponentMelds?: Meld[];
  opponentPlayers?: Array<Pick<GameState['players'][number], 'deadTaken' | 'hand'>>;
  discardPile?: Tile[];
  preferences?: AiPreferences;
};

export function chooseDiscard(
  hand: Tile[],
  excludedTileId: string | null = null,
  options: ChooseDiscardOptions = {},
): Tile {
  const preferences = options.preferences ?? DEFAULT_AI_PREFERENCES;
  const opponentMelds = options.opponentMelds ?? [];
  const opponentPlayers = options.opponentPlayers ?? [];
  const discardPile = options.discardPile ?? [];
  const opponentHasTakenDead = opponentPlayers.some((player) => player.deadTaken);
  const opponentNearCut = isOpponentNearCut(opponentMelds, opponentPlayers);
  const opponentHasCanasta = preferences.avoidOpponentMeldExtensions
    && opponentMelds.some(isCanasta);
  const score = (tile: Tile) => {
    const sameValue = hand.filter((other) => other.id !== tile.id && other.kind === 'number' && other.value === tile.value).length;
    const sameRun = tile.kind === 'number'
      ? hand.filter((other) => {
        const distance = Math.abs(other.value - tile.value);
        const wrapsThroughOne = distance >= 11;
        return other.id !== tile.id && other.kind === 'number' && other.color === tile.color && (distance <= 2 || wrapsThroughOne);
      }).length
      : 0;
    const discardPileAfterTile = [...discardPile, tile];
    const helpsOpponentCanasta = preferences.avoidOpponentCanastaDiscards
      && opponentMelds.some((meld) => canCompleteCanastaFromDiscardPile(meld, discardPileAfterTile));
    const extendsOpponentMeld = preferences.avoidOpponentMeldExtensions
      && !opponentHasCanasta
      && opponentMelds.some((meld) => [5, 6].some((targetSize) =>
        canExtendOpponentMeldToSize(meld, discardPileAfterTile, targetSize)));
    const tilePointsScore = opponentNearCut ? -tilePoints(tile) : opponentHasTakenDead ? 0 : tilePoints(tile);
    return (tile.kind === 'joker' ? 120 : tile.value === 2 ? 80 : 0)
      + sameValue * 12 + sameRun * 12 + tilePointsScore
      + (helpsOpponentCanasta || extendsOpponentMeld ? 1000 : 0);
  };
  const candidates = hand.filter((tile) => tile.id !== excludedTileId);
  const discard = candidates.length === 1
    ? candidates[0]
    : candidates
      .map((tile) => ({ tile, score: score(tile) }))
      .sort((a, b) => a.score - b.score)[0]?.tile;
  if (!discard) throw new GameRuleError('No hay una ficha legal para descartar.');
  return discard;
}

type MeldPlan = { tiles: Tile[]; value: number };

type DiscardMeldActionPlan =
  | { kind: 'lay'; tileIds: string[]; value: number }
  | { kind: 'extend'; meldId: string; tileIds: string[]; value: number };

function getMeldValue(
  tiles: Tile[],
  preferences: AiPreferences,
  kind: ReturnType<typeof getMeldKind> = getCachedMeldKind(tiles),
  penalizedWildTileIds?: Set<string>,
): number {
  if (!kind) return Number.NEGATIVE_INFINITY;
  const preferenceBonus = preferences.preferredMeldKind === 'none' || kind === preferences.preferredMeldKind
    ? preferences.meldKindPreferenceBonus
    : 0;
  return tiles.length * MELD_VALUE_PER_TILE
    + (tiles.length >= 7 ? 100 : 0)
    + preferenceBonus
    - tiles.filter((tile) =>
      isWild(tile) && (!penalizedWildTileIds || penalizedWildTileIds.has(tile.id))).length * MELD_WILD_TILE_PENALTY;
}

function findBestMeldPlan(
  hand: Tile[],
  isAllowed: (tiles: Tile[]) => boolean,
  preferences: AiPreferences,
  requiredTileIds?: Set<string>,
  discardTiles?: Tile[],
  penalizedWildTileIds?: Set<string>,
): MeldPlan | null {
  let best: MeldPlan | null = null;
  const selected: Tile[] = [];
  const search = (start: number): void => {
    const kind = selected.length >= 3 ? getCachedMeldKind(selected) : null;
    if (
      kind
      && (!requiredTileIds || selected.some((tile) => requiredTileIds.has(tile.id)))
      && isAllowed(selected)
    ) {
      const selectedIds = new Set(selected.map((tile) => tile.id));
      const unusedDiscardCount = requiredTileIds
        ? (discardTiles ?? []).filter((tile) =>
          !isWild(tile) && !selectedIds.has(tile.id)).length
        : 0;
      const value = getMeldValue(selected, preferences, kind, penalizedWildTileIds)
        - unusedDiscardCount * UNUSED_DISCARD_TILE_PENALTY;
      if (!best || value > best.value) best = { tiles: [...selected], value };
    }
    if (selected.length === MAX_MELD_CANDIDATE_SIZE) return;
    for (let index = start; index < hand.length; index += 1) {
      const tile = hand[index];
      if (!canStillFormMeld(selected, tile)) continue;
      selected.push(tile);
      search(index + 1);
      selected.pop();
    }
  };
  search(0);
  return best;
}

function getDiscardMeldValue(
  tiles: Tile[],
  kind: Meld['kind'],
  preferences: AiPreferences,
  target: GameState['target'],
  hasCanastaBeforeLift: boolean,
): number {
  const value = getMeldValue(tiles, preferences, kind);
  if (tiles.length < 7) return value;
  const canasta = { id: 'discard-evaluation', kind, tiles, team: 0 };
  return value - 100 + getDiscardCanastaBonus(canasta, target, hasCanastaBeforeLift);
}

function getDiscardCanastaBonus(
  meld: Meld,
  target: GameState['target'],
  hasCanastaBeforeLift: boolean,
): number {
  if (!isCanasta(meld)) return 0;
  const canastaBonus = target === 'cut'
    ? hasCanastaBeforeLift ? 0 : 100
    : hasCanastaBeforeLift ? 100 : 200;
  const pureCanastaBonus = target !== 'cut' && isPureMeld(meld) ? 100 : 0;
  return canastaBonus + pureCanastaBonus;
}

function getMeldExtensionPlanValue(
  state: GameState,
  plan: MeldExtensionPlan,
  availableTiles: Tile[],
  discardTiles: Tile[],
  handTileIds: Set<string>,
  preferences: AiPreferences,
): number {
  const meld = state.melds.find((candidate) => candidate.id === plan.meldId);
  if (!meld) return Number.NEGATIVE_INFINITY;
  const addedTiles = plan.tileIds
    .map((tileId) => availableTiles.find((tile) => tile.id === tileId))
    .filter((tile): tile is Tile => tile !== undefined);
  if (addedTiles.length !== plan.tileIds.length) return Number.NEGATIVE_INFINITY;

  const extendedMeld = { ...meld, tiles: [...meld.tiles, ...addedTiles] };
  const hasCanastaBeforeLift = state.melds.some((candidate) =>
    candidate.team === meld.team && isCanasta(candidate));
  const canastaBonusGain = getDiscardCanastaBonus(
    extendedMeld,
    state.target,
    hasCanastaBeforeLift,
  ) - getDiscardCanastaBonus(meld, state.target, hasCanastaBeforeLift);
  const usedTileIds = new Set(plan.tileIds);
  const unusedDiscardCount = discardTiles.filter((tile) =>
    !isWild(tile) && !usedTileIds.has(tile.id)).length;

  return getMeldValue(addedTiles, preferences, plan.kind, handTileIds)
    + canastaBonusGain
    - unusedDiscardCount * UNUSED_DISCARD_TILE_PENALTY;
}

function collectDiscardMeldCandidates(
  tiles: Tile[],
  discardTileIds: Set<string>,
  handTileIds: Set<string>,
  preferences: AiPreferences,
  maxNodes: number,
  target: GameState['target'],
  hasCanastaBeforeLift: boolean,
  method: string,
): DiscardMeldCandidate[] {
  const tileIndexes = new Map(tiles.map((tile, index) => [tile.id, index]));
  const candidates = new Map<string, DiscardMeldCandidate>();
  const nodesPerRunCategory = Math.ceil(maxNodes * 0.7 / COLORS.length);
  const nodesPerLegCategory = Math.ceil(maxNodes * 0.3 / 13);
  let totalNodes = 0;
  let exhaustionReported = false;
  const reportExhaustion = (budgetType: string, method: string, limit: number) => {
    if (exhaustionReported) return;
    exhaustionReported = true;
    logGameDebug('computer:budget-exhausted', { budgetType, method, limit });
  };

  const searchCategory = (categoryTiles: Tile[], maxCategoryNodes: number, category: string) => {
    let categoryNodes = 0;
    const selected: Tile[] = [];
    const search = (start: number): void => {
      if (categoryNodes >= maxCategoryNodes || totalNodes >= maxNodes) {
        reportExhaustion(
          totalNodes >= maxNodes ? 'discard-meld-candidate-search' : 'discard-meld-category-search',
          `${method} (${category})`,
          totalNodes >= maxNodes ? maxNodes : maxCategoryNodes,
        );
        return;
      }
      categoryNodes += 1;
      totalNodes += 1;

      if (selected.length >= 3) {
        const kind = getCachedMeldKind(selected);
        if (kind) {
          let mask = 0n;
          for (const tile of selected) {
            const index = tileIndexes.get(tile.id);
            if (index !== undefined) mask |= 1n << BigInt(index);
          }
          const usesDiscard = selected.some((tile) => discardTileIds.has(tile.id));
          candidates.set(mask.toString(), {
            mask,
            tileIds: selected.map((tile) => tile.id),
            value: getDiscardMeldValue(selected, kind, preferences, target, hasCanastaBeforeLift),
            usesDiscard,
            usesHand: selected.some((tile) => handTileIds.has(tile.id)),
          });
        }
      }

      if (selected.length >= MAX_DISCARD_MELD_SIZE) return;
      for (let index = start; index < categoryTiles.length; index += 1) {
        if (categoryNodes >= maxCategoryNodes || totalNodes >= maxNodes) {
          reportExhaustion(
            totalNodes >= maxNodes ? 'discard-meld-candidate-search' : 'discard-meld-category-search',
            `${method} (${category})`,
            totalNodes >= maxNodes ? maxNodes : maxCategoryNodes,
          );
          return;
        }
        const tile = categoryTiles[index];
        if (!canStillFormMeld(selected, tile)) continue;
        selected.push(tile);
        search(index + 1);
        selected.pop();
      }
    };

    search(0);
  };

  const orderTiles = (categoryTiles: Tile[]) => categoryTiles.sort((a, b) =>
    Number(a.kind === 'joker') - Number(b.kind === 'joker')
    || a.value - b.value
    || a.id.localeCompare(b.id));

  for (const color of COLORS) {
    searchCategory(orderTiles(tiles.filter((tile) =>
      isWild(tile) || tile.color === color)), nodesPerRunCategory, `run-${color}`);
  }
  for (let value = 1; value <= 13; value += 1) {
    searchCategory(orderTiles(tiles.filter((tile) =>
      tile.kind === 'joker' || tile.value === 2 || tile.value === value)), nodesPerLegCategory, `set-${value}`);
  }

  return [...candidates.values()];
}

function compareDiscardMeldCandidates(a: DiscardMeldCandidate, b: DiscardMeldCandidate): number {
  return b.value - a.value
    || b.tileIds.length - a.tileIds.length
    || Number(b.usesDiscard) - Number(a.usesDiscard);
}

function getUnusedDiscardCost(
  discard: Tile[],
  availableTiles: Tile[],
  usedTileIds: Set<string>,
  additionalUnusedTilePenalty = 0,
): number {
  const remainingTiles = availableTiles.filter((tile) => !usedTileIds.has(tile.id));
  let cost = 0;

  for (const tile of discard) {
    if (usedTileIds.has(tile.id)) continue;
    if (isWild(tile)) {
      cost += additionalUnusedTilePenalty;
      cost -= tile.kind === 'joker' ? UNUSED_DISCARD_JOKER_VALUE : UNUSED_DISCARD_TWO_VALUE;
      continue;
    }

    let compatiblePartners = 0;
    for (const other of remainingTiles) {
      if (other.id === tile.id || !canStillFormMeld([tile], other)) continue;
      compatiblePartners += 1;
      if (compatiblePartners >= 2) break;
    }
    cost += (compatiblePartners >= 2
      ? SUPPORTED_DISCARD_TILE_PENALTY
      : compatiblePartners === 1
        ? WEAKLY_SUPPORTED_DISCARD_TILE_PENALTY
        : UNSUPPORTED_DISCARD_TILE_PENALTY) + additionalUnusedTilePenalty;
  }

  return cost;
}

function hasPureCanasta(
  tiles: Tile[],
  requiredDiscardTileIds: Set<string> = new Set(),
  requiredHandTileIds: Set<string> = new Set(),
): boolean {
  const naturalTiles = tiles.filter((tile) =>
    tile.kind === 'number' && tile.value !== 2 && tile.color !== null);
  const byValue = new Map<number, Tile[]>();
  for (const tile of naturalTiles) {
    const sameValue = byValue.get(tile.value) ?? [];
    sameValue.push(tile);
    byValue.set(tile.value, sameValue);
  }
  for (const sameValue of byValue.values()) {
    if (sameValue.length >= 7
      && sameValue.some((tile) => requiredDiscardTileIds.has(tile.id))
      && sameValue.some((tile) => requiredHandTileIds.has(tile.id))) return true;
  }

  for (const color of COLORS) {
    for (let start = 0; start <= RUN_SEQUENCE_VALUES.length - 7; start += 1) {
      const positions = RUN_SEQUENCE_VALUES.slice(start, start + 7);
      const selected: Tile[] = [];
      const selectedIds = new Set<string>();
      const search = (position: number): boolean => {
        if (position === positions.length) {
          return selected.some((tile) => requiredDiscardTileIds.has(tile.id))
            && selected.some((tile) => requiredHandTileIds.has(tile.id));
        }
        for (const tile of naturalTiles) {
          if (tile.color !== color || tile.value !== positions[position] || selectedIds.has(tile.id)) continue;
          selected.push(tile);
          selectedIds.add(tile.id);
          if (search(position + 1)) return true;
          selected.pop();
          selectedIds.delete(tile.id);
        }
        return false;
      };
      if (search(0)) return true;
    }
  }
  return false;
}

function getBestDiscardMeldPlanValue(
  candidates: DiscardMeldCandidate[],
  availableTiles: Tile[],
  discard: Tile[],
  requireDiscardTile: boolean,
  additionalUnusedTilePenalty = 0,
): number {
  const orderedCandidates = [...candidates].sort(compareDiscardMeldCandidates);
  const anchors = requireDiscardTile
    ? orderedCandidates.filter((candidate) => candidate.usesDiscard && candidate.usesHand)
      .slice(0, MAX_DISCARD_PLAN_ANCHORS)
    : [null];
  let bestValue = Number.NEGATIVE_INFINITY;

  for (const anchor of anchors) {
    let usedMask = anchor?.mask ?? 0n;
    let value = anchor?.value ?? 0;
    const usedTileIds = new Set(anchor?.tileIds ?? []);

    for (const candidate of orderedCandidates) {
      if (candidate.value <= 0 || (candidate.mask & usedMask) !== 0n) continue;
      usedMask |= candidate.mask;
      value += candidate.value;
      for (const tileId of candidate.tileIds) usedTileIds.add(tileId);
    }

    if (requireDiscardTile) {
      value -= getUnusedDiscardCost(discard, availableTiles, usedTileIds, additionalUnusedTilePenalty);
    }
    bestValue = Math.max(bestValue, value);
  }

  return bestValue;
}

function evaluateDiscardPile(
  state: GameState,
  playerId: number,
  hand: Tile[],
  discardTiles: Tile[],
  allDiscardTiles: Tile[],
  preferences: AiPreferences,
): number {
  const team = state.players[playerId].team;
  const hasCanasta = state.melds.some((meld) => meld.team === team && isCanasta(meld));
  const discardTileIds = new Set(discardTiles.map((tile) => tile.id));
  const handTileIds = new Set(hand.map((tile) => tile.id));
  const liftedTiles = [...hand, ...discardTiles];
  const liftedCandidates = collectDiscardMeldCandidates(
    liftedTiles,
    discardTileIds,
    handTileIds,
    preferences,
    MAX_DISCARD_EVALUATION_NODES - MAX_DISCARD_BASELINE_EVALUATION_NODES,
    state.target,
    hasCanasta,
    'evaluateDiscardPile (lifted hand)',
  );
  const handCandidates = collectDiscardMeldCandidates(
    hand,
    new Set(),
    handTileIds,
    preferences,
    MAX_DISCARD_BASELINE_EVALUATION_NODES,
    state.target,
    hasCanasta,
    'evaluateDiscardPile (current hand)',
  );
  const liftedValue = getBestDiscardMeldPlanValue(
    liftedCandidates,
    liftedTiles,
    allDiscardTiles,
    true,
    state.target === 'cut' && hasCanasta ? UNUSED_DISCARD_TILE_ADDITIONAL_PENALTY : 0,
  );
  const handValue = getBestDiscardMeldPlanValue(handCandidates, hand, [], false);
  const canReleaseJoker = (state.target !== 'cut' || !hasCanasta)
    && hand.some(isWild)
    && canFormCanastaFromHand(hand)
    && !hasPureCanasta(hand)
    && hasPureCanasta(liftedTiles, discardTileIds, handTileIds);
  return liftedValue - handValue
    + (canReleaseJoker ? RELEASED_JOKER_VALUE : 0)
    - allDiscardTiles.length * DISCARD_TILE_PICKUP_COST;
}

function evaluateEmptyStockDiscardPile(
  state: GameState,
  lifted: GameState,
  playerId: number,
  hand: Tile[],
  discard: Tile[],
  preferences: AiPreferences,
  hasCanastaAfterLift: boolean,
  hasCanastaBeforeLift: boolean,
  hasGuaranteedDeadTakingSequence: boolean,
  hasGuaranteedRoundClosingSequence: boolean,
  shouldReserveUnneededRunWilds: () => boolean,
): number {
  if (!hasCanastaAfterLift) return Number.NEGATIVE_INFINITY;

  const discardIds = new Set(discard.map((tile) => tile.id));
  const handIds = new Set(hand.map((tile) => tile.id));
  const availableTiles = lifted.players[playerId].hand;
  const tilesById = new Map(availableTiles.map((tile) => [tile.id, tile]));
  const candidates = collectDiscardMeldCandidates(
    availableTiles,
    discardIds,
    handIds,
    preferences,
    MAX_DISCARD_EVALUATION_NODES,
    state.target,
    hasCanastaBeforeLift,
    'evaluateEmptyStockDiscardPile',
  ).flatMap((candidate) => {
    const tiles = candidate.tileIds
      .map((tileId) => tilesById.get(tileId))
      .filter((tile): tile is Tile => tile !== undefined);
    if (
      tiles.length !== candidate.tileIds.length
      || !getAllowedComputerMeld(
        lifted,
        playerId,
        tiles,
        hasGuaranteedDeadTakingSequence,
        hasGuaranteedRoundClosingSequence,
        availableTiles,
        shouldReserveUnneededRunWilds,
      )
    ) return [];

    const meld = { id: 'empty-stock-evaluation', kind: getCachedMeldKind(tiles)!, tiles, team: state.players[playerId].team };
    const value = tiles.reduce((sum, tile) =>
      sum + tilePoints(tile) * (handIds.has(tile.id) ? 2 : 1), 0);
    return [{
      ...candidate,
      value: value + getDiscardCanastaBonus(meld, state.target, hasCanastaBeforeLift),
      isCanasta: isCanasta(meld),
    }];
  });
  const orderedCandidates = [...candidates].sort(compareDiscardMeldCandidates);
  const existingMeldPoints = state.target === 'cut' || hasCanastaBeforeLift
    ? 0
    : state.melds
      .filter((meld) => meld.team === state.players[playerId].team)
      .flatMap((meld) => meld.tiles)
      .reduce((sum, tile) => sum + tilePoints(tile), 0) * 2;
  let bestValue = Number.NEGATIVE_INFINITY;

  const evaluatePlan = (anchor: (typeof orderedCandidates)[number] | null): number => {
    let usedMask = anchor?.mask ?? 0n;
    let value = anchor?.value ?? 0;
    const usedTileIds = new Set(anchor?.tileIds ?? []);

    for (const candidate of orderedCandidates) {
      if (candidate.value <= 0 || (candidate.mask & usedMask) !== 0n) continue;
      usedMask |= candidate.mask;
      value += candidate.value;
      for (const tileId of candidate.tileIds) usedTileIds.add(tileId);
    }

    if (!hasCanastaBeforeLift && !anchor?.isCanasta) return Number.NEGATIVE_INFINITY;
    const unusedDiscardPoints = discard
      .filter((tile) => !usedTileIds.has(tile.id))
      .reduce((sum, tile) => sum + tilePoints(tile)
        + (state.target === 'cut' && hasCanastaBeforeLift ? UNUSED_DISCARD_TILE_ADDITIONAL_PENALTY : 0), 0);
    return value + existingMeldPoints - unusedDiscardPoints;
  };

  if (hasCanastaBeforeLift) {
    bestValue = evaluatePlan(null);
  } else {
    for (const candidate of orderedCandidates) {
      if (!candidate.isCanasta) continue;
      bestValue = Math.max(bestValue, evaluatePlan(candidate));
    }
  }
  return bestValue;
}

function canExtendMeldWithDiscard(state: GameState, playerId: number, discardWindow: number): boolean {
  const team = state.players[playerId].team;
  if (state.melds.some((meld) => meld.team === team && isCanasta(meld))) return false;
  const lifted = tryRuleAction(() => takeDiscardPile(state, playerId));
  if (!lifted) return false;
  const discardIds = new Set(state.discard.slice(-discardWindow).map((tile) => tile.id));
  const candidates = lifted.players[playerId].hand;

  for (const meld of state.melds) {
    if (meld.team !== team) continue;
    const targetLength = meld.tiles.length < 6 ? 6 : 7;
    const needed = targetLength - meld.tiles.length;
    const selected: Tile[] = [];
    let canExtend = false;

    const search = (start: number): void => {
      if (selected.length === needed) {
        if (
          selected.some((tile) => discardIds.has(tile.id)) &&
          getCachedMeldKind([...meld.tiles, ...selected]) === meld.kind &&
          tryRuleAction(() => addToMeld(lifted, playerId, meld.id, selected.map((tile) => tile.id)))
        ) {
          canExtend = true;
        }
        return;
      }

      for (let index = start; index < candidates.length; index += 1) {
        const tile = candidates[index];
        if (!canStillFormMeld([...selected, ...meld.tiles], tile)) continue;
        selected.push(tile);
        search(index + 1);
        selected.pop();
        if (canExtend) return;
      }
    };

    search(0);
    if (canExtend) return true;
  }
  return false;
}

function canCompleteCanastaOnOwnMeldFromDiscard(
  state: GameState,
  lifted: GameState,
  playerId: number,
  discardWindow: number,
  allowAdditionalCanasta = false,
  requireDiscardTile = true,
): boolean {
  const team = state.players[playerId].team;
  if (
    !allowAdditionalCanasta
    && state.melds.some((meld) => meld.team === team && isCanasta(meld))
  ) return false;
  const discardIds = new Set(state.discard.slice(-discardWindow).map((tile) => tile.id));

  for (const meld of state.melds) {
    if (meld.team !== team || meld.tiles.length >= 7) continue;
    const needed = 7 - meld.tiles.length;
    const candidates = lifted.players[playerId].hand;
    const selected: Tile[] = [];
    let canComplete = false;

    const search = (start: number): void => {
      if (selected.length === needed) {
        if (
          (!requireDiscardTile || selected.some((tile) => discardIds.has(tile.id)))
          && getCachedMeldKind([...meld.tiles, ...selected]) === meld.kind
        ) {
          const candidate = tryRuleAction(() => addToMeld(lifted, playerId, meld.id, selected.map((tile) => tile.id)));
          canComplete = candidate?.melds.some((candidateMeld) =>
            candidateMeld.id === meld.id && isCanasta(candidateMeld)) ?? false;
        }
        return;
      }

      for (let index = start; index < candidates.length; index += 1) {
        const tile = candidates[index];
        if (requireDiscardTile && !canStillFormMeld([...selected, ...meld.tiles], tile)) continue;
        selected.push(tile);
        search(index + 1);
        selected.pop();
        if (canComplete) return;
      }
    }

    search(0);
    if (canComplete) return true;
  }
  return false;
}

function mayExtendMeld(meld: GameState['melds'][number], tile: Tile): boolean {
  if (isWild(tile)) return true;
  return meld.tiles.some((existing) => existing.kind === 'number' && (
    meld.kind === 'leg' ? existing.value === tile.value : existing.color === tile.color
  ));
}

function canExtendMeldWithDiscardTiles(
  meld: Meld,
  candidates: Tile[],
  count: number,
  isAllowed: (tiles: Tile[]) => boolean,
  firstSelectionLimit = candidates.length,
): boolean {
  const selected: Tile[] = [];
  const search = (start: number): boolean => {
    if (selected.length === count) {
      const tiles = [...meld.tiles, ...selected];
      return getCachedMeldKind(tiles) === meld.kind && isAllowed(tiles);
    }

    const end = selected.length === 0 ? firstSelectionLimit : candidates.length;
    for (let index = start; index < end; index += 1) {
      const tile = candidates[index];
      if (!canStillFormMeld([...meld.tiles, ...selected], tile)) continue;
      selected.push(tile);
      const canExtend = search(index + 1);
      selected.pop();
      if (canExtend) return true;
    }
    return false;
  };
  return search(0);
}

function getCompatibleDiscardTiles(meld: Meld, discardPile: Tile[]): Tile[] {
  return discardPile.filter((tile) =>
    !meld.tiles.some((existing) => existing.id === tile.id) && mayExtendMeld(meld, tile));
}

function canExtendOpponentMeldToSize(meld: Meld, discardPile: Tile[], targetSize: number): boolean {
  const needed = targetSize - meld.tiles.length;
  if (needed <= 0) return false;
  const candidates = getCompatibleDiscardTiles(meld, discardPile);
  return canExtendMeldWithDiscardTiles(meld, candidates, needed, () => true);
}

function canFormMeldOfSizeWithDiscardTile(tiles: Tile[], size: number, discardIds: Set<string>): boolean {
  const discardTiles = tiles.filter((tile) => discardIds.has(tile.id));
  const candidates = [...discardTiles, ...tiles.filter((tile) => !discardIds.has(tile.id))];
  const selected: Tile[] = [];
  const search = (start: number): boolean => {
    if (selected.length === size) {
      return selected.some((tile) => discardIds.has(tile.id)) && getCachedMeldKind(selected) !== null;
    }
    if (tiles.length - start < size - selected.length) return false;

    const end = selected.length === 0 ? discardTiles.length : candidates.length;
    for (let index = start; index < end; index += 1) {
      const tile = candidates[index];
      if (!canStillFormMeld(selected, tile)) continue;
      selected.push(tile);
      const canForm = search(index + 1);
      selected.pop();
      if (canForm) return true;
    }
    return false;
  };
  return search(0);
}

function canFormCanastaWithDiscard(state: GameState, playerId: number): boolean {
  const team = state.players[playerId].team;
  const discardIds = new Set(state.discard.map((tile) => tile.id));
  const available = [...state.discard, ...state.players[playerId].hand];
  if (canFormMeldOfSizeWithDiscardTile(available, 7, discardIds)) return true;

  for (const meld of state.melds) {
    if (meld.team !== team) continue;
    const needed = 7 - meld.tiles.length;
    if (needed <= 0) continue;
    const candidates = getCompatibleDiscardTiles(meld, available);
    const firstSelectionLimit = candidates.filter((tile) => discardIds.has(tile.id)).length;
    if (canExtendMeldWithDiscardTiles(meld, candidates, needed, (tiles) =>
      tiles.some((tile) => discardIds.has(tile.id)) && isCanasta({ ...meld, tiles }), firstSelectionLimit)) {
      return true;
    }
  }
  return false;
}

function canCompleteCanastaFromDiscardPile(meld: Meld, discardPile: Tile[]): boolean {
  const candidates = getCompatibleDiscardTiles(meld, discardPile);

  const canExtendWith = (count: number, predicate: (tiles: Tile[]) => boolean): boolean => {
    return canExtendMeldWithDiscardTiles(meld, candidates, count, predicate);
  };

  const needed = 7 - meld.tiles.length;
  if (needed > 0 && canExtendWith(needed, (tiles) => isCanasta({ ...meld, tiles }))) return true;

  if (!isCanasta(meld) || isPureMeld(meld) || meld.tiles.some((tile) => tile.kind === 'joker')) return false;
  for (let count = 1; count <= Math.min(2, candidates.length); count += 1) {
    if (canExtendWith(count, (tiles) => isPureMeld({ ...meld, tiles }))) return true;
  }
  return false;
}

function isOpponentNearCut(
  opponentMelds: Meld[],
  opponentPlayers: Array<Pick<GameState['players'][number], 'deadTaken' | 'hand'>>,
): boolean {
  return opponentMelds.some(isCanasta)
    && opponentPlayers.some((player) => player.deadTaken)
    && opponentPlayers.some((player) => player.hand.length === 1 || player.hand.length === 2);
}

function meldActionClosesRound(candidate: GameState, playerId: number): boolean {
  if (candidate.phase === 'round-over' || candidate.phase === 'match-over') return true;
  const [lastTile] = candidate.players[playerId].hand;
  if (candidate.phase !== 'play' || !lastTile) return false;
  const discarded = tryRuleAction(() => discardTile(candidate, playerId, lastTile.id));
  return discarded?.phase === 'round-over' || discarded?.phase === 'match-over';
}

function wildActionTakesDead(state: GameState, candidate: GameState, playerId: number): boolean {
  const team = state.players[playerId].team;
  const teamHadTakenDead = state.players.some((player) => player.team === team && player.deadTaken);
  const teamHasTakenDead = candidate.players.some((player) => player.team === team && player.deadTaken);
  return !teamHadTakenDead && teamHasTakenDead;
}

function getOwnSequenceStateKey(state: GameState, playerId: number): string {
  const team = state.players[playerId].team;
  const hand = state.players[playerId].hand
    .map((tile) => tile.id)
    .sort()
    .join(',');
  const melds = state.melds
    .filter((meld) => meld.team === team)
    .map((meld) => `${meld.id}:${meld.kind}:${meld.tiles.map((tile) => tile.id).sort().join(',')}`)
    .sort()
    .join('|');
  const teamTakenDead = state.players
    .filter((player) => player.team === team)
    .map((player) => `${player.id}:${player.deadTaken}`)
    .sort()
    .join(',');
  const deadPile = state.deadPiles[team]?.map((tile) => tile.id).sort().join(',') ?? '';
  return [
    playerId,
    state.mode,
    state.phase,
    state.restrictedDiscardTileId ?? '',
    teamTakenDead,
    deadPile,
    hand,
    melds,
  ].join('|');
}

function canTakeDeadAfterMeldSequence(state: GameState, candidate: GameState, playerId: number): boolean {
  const takeDeadCacheKey = `${getOwnSequenceStateKey(state, playerId)}=>${getOwnSequenceStateKey(candidate, playerId)}`;
  if (activeTakeDeadSequenceCache) {
    const cached = activeTakeDeadSequenceCache.get(takeDeadCacheKey);
    if (cached !== undefined) {
      if (activeTakeDeadSequenceCacheStats) activeTakeDeadSequenceCacheStats.hits += 1;
      return cached;
    }
    if (activeTakeDeadSequenceCacheStats) activeTakeDeadSequenceCacheStats.misses += 1;
  }
  const team = state.players[playerId].team;
  if (
    state.players.some((player) => player.team === team && player.deadTaken)
    || !candidate.deadPiles[team]?.length
  ) {
    activeTakeDeadSequenceCache?.set(takeDeadCacheKey, false);
    return false;
  }
  if (candidate.players.some((player) => player.team === team && player.deadTaken)) {
    activeTakeDeadSequenceCache?.set(takeDeadCacheKey, true);
    return true;
  }

  const searchBudget = candidate.players[playerId].hand.length > 14
    ? createMeldPlanSearchBudget(
      MAX_LARGE_HAND_COMPLETION_SEARCH_NODES,
      'large-hand-completion-search',
      'canTakeDeadAfterMeldSequence',
    )
    : undefined;
  const visited = new Set<string>();
  const canPlayOut = (current: GameState): boolean => {
    const stateCacheKey = `take-dead|${getOwnSequenceStateKey(current, playerId)}`;
    if (activeMeldSequenceStateCache) {
      const cached = activeMeldSequenceStateCache.get(stateCacheKey);
      if (cached !== undefined) return cached;
    }
    if (!consumeMeldSearchNode(searchBudget)) return false;
    const hand = current.players[playerId].hand;
    if (canMeldHandCompletely(hand, false, searchBudget)) {
      activeMeldSequenceStateCache?.set(stateCacheKey, true);
      return true;
    }
    if (hand.some((tile) =>
      tile.id !== current.restrictedDiscardTileId
      && canMeldHandCompletely(
        hand.filter((handTile) => handTile.id !== tile.id),
        false,
        searchBudget,
      ))) {
      activeMeldSequenceStateCache?.set(stateCacheKey, true);
      return true;
    }

    const key = [
      hand.map((tile) => tile.id).sort().join(','),
      ...current.melds
        .filter((meld) => meld.team === team)
        .map((meld) => `${meld.id}:${meld.tiles.map((tile) => tile.id).join(',')}`),
    ].join('|');
    if (visited.has(key)) {
      if (!searchBudget || searchBudget.remaining > 0) activeMeldSequenceStateCache?.set(stateCacheKey, false);
      return false;
    }
    visited.add(key);

    for (const meld of current.melds) {
      if (meld.team !== team) continue;
      for (const tile of hand) {
        if (!mayExtendMeld(meld, tile) || getCachedMeldKind([...meld.tiles, tile]) !== meld.kind) continue;
        const extended = tryRuleAction(() => addToMeld(current, playerId, meld.id, [tile.id]));
        if (!extended) continue;
        if (extended.players[playerId].deadTaken || canPlayOut(extended)) {
          activeMeldSequenceStateCache?.set(stateCacheKey, true);
          return true;
        }
      }
    }
    if (!searchBudget || searchBudget.remaining > 0) activeMeldSequenceStateCache?.set(stateCacheKey, false);
    return false;
  };

  const result = canPlayOut(candidate);
  if (result || !searchBudget || searchBudget.remaining > 0) {
    activeTakeDeadSequenceCache?.set(takeDeadCacheKey, result);
  }
  return result;
}

function canCloseAfterMeldSequence(state: GameState, playerId: number): boolean {
  const closeCacheKey = getOwnSequenceStateKey(state, playerId);
  if (activeCloseSequenceCache) {
    const cached = activeCloseSequenceCache.get(closeCacheKey);
    if (cached !== undefined) {
      if (activeCloseSequenceCacheStats) activeCloseSequenceCacheStats.hits += 1;
      return cached;
    }
    if (activeCloseSequenceCacheStats) activeCloseSequenceCacheStats.misses += 1;
  }
  const player = state.players[playerId];
  const team = player.team;
  const teamHasTakenDead = state.players.some((member) => member.team === team && member.deadTaken);
  if (!teamHasTakenDead && state.deadPiles[team]?.length) {
    activeCloseSequenceCache?.set(closeCacheKey, false);
    return false;
  }

  const searchBudget = player.hand.length > 14
    ? createMeldPlanSearchBudget(
      MAX_LARGE_HAND_COMPLETION_SEARCH_NODES,
      'large-hand-completion-search',
      'canCloseAfterMeldSequence',
    )
    : undefined;
  const visited = new Set<string>();
  const canPlayOut = (current: GameState): boolean => {
    const stateCacheKey = `close|${getOwnSequenceStateKey(current, playerId)}`;
    if (activeMeldSequenceStateCache) {
      const cached = activeMeldSequenceStateCache.get(stateCacheKey);
      if (cached !== undefined) return cached;
    }
    if (current.phase === 'round-over' || current.phase === 'match-over') {
      activeMeldSequenceStateCache?.set(stateCacheKey, true);
      return true;
    }
    if (!consumeMeldSearchNode(searchBudget)) return false;
    const hand = current.players[playerId].hand;
    const needsCanasta = !current.melds.some((meld) => meld.team === team && isCanasta(meld));
    if (canMeldHandCompletely(hand, needsCanasta, searchBudget)) {
      activeMeldSequenceStateCache?.set(stateCacheKey, true);
      return true;
    }
    if (hand.some((tile) =>
      tile.id !== current.restrictedDiscardTileId
      && canMeldHandCompletely(
        hand.filter((handTile) => handTile.id !== tile.id),
        needsCanasta,
        searchBudget,
      )
    )) {
      activeMeldSequenceStateCache?.set(stateCacheKey, true);
      return true;
    }

    const key = [
      hand.map((tile) => tile.id).sort().join(','),
      ...current.melds
        .filter((meld) => meld.team === team)
        .map((meld) => `${meld.id}:${meld.tiles.map((tile) => tile.id).join(',')}`),
    ].join('|');
    if (visited.has(key)) {
      if (!searchBudget || searchBudget.remaining > 0) activeMeldSequenceStateCache?.set(stateCacheKey, false);
      return false;
    }
    visited.add(key);

    for (const meld of current.melds) {
      if (meld.team !== team) continue;
      for (const tile of hand) {
        if (!mayExtendMeld(meld, tile) || getCachedMeldKind([...meld.tiles, tile]) !== meld.kind) continue;
        const extended = tryRuleAction(() => addToMeld(current, playerId, meld.id, [tile.id]));
        if (!extended) continue;
        if (extended.phase === 'round-over' || extended.phase === 'match-over') {
          activeMeldSequenceStateCache?.set(stateCacheKey, true);
          return true;
        }
        if (canPlayOut(extended)) {
          activeMeldSequenceStateCache?.set(stateCacheKey, true);
          return true;
        }
      }
    }
    if (!searchBudget || searchBudget.remaining > 0) activeMeldSequenceStateCache?.set(stateCacheKey, false);
    return false;
  };

  const result = canPlayOut(state);
  if (result || !searchBudget || searchBudget.remaining > 0) {
    activeCloseSequenceCache?.set(closeCacheKey, result);
  }
  return result;
}

function getRunWildcardPosition(meld: Meld): { index: number; start: number } | null {
  const runColor = meld.tiles.find((tile) => tile.kind === 'number' && tile.value !== 2)?.color;
  if (meld.kind !== 'run' || !runColor) return null;

  for (let start = 0; start <= RUN_SEQUENCE_VALUES.length - meld.tiles.length; start += 1) {
    let wildcardIndex: number | null = null;
    let valid = true;
    for (let index = 0; index < meld.tiles.length; index += 1) {
      const tile = meld.tiles[index];
      if (tile.kind === 'number' && tile.color === runColor && tile.value === RUN_SEQUENCE_VALUES[start + index]) continue;
      if (!isWild(tile) || wildcardIndex !== null) {
        valid = false;
        break;
      }
      wildcardIndex = index;
    }
    if (valid && wildcardIndex !== null) return { index: wildcardIndex, start };
  }
  return null;
}

function getRunWildcardIndex(meld: Meld): number | null {
  return getRunWildcardPosition(meld)?.index ?? null;
}

function canHelpPurifyRunCanasta(meld: Meld, tile: Tile): boolean {
  if (!isCanasta(meld) || meld.kind !== 'run') return false;
  const runColor = meld.tiles.find((tile) => tile.kind === 'number' && tile.value !== 2)?.color;
  const wildcardTwoIndex = meld.tiles.findIndex((meldTile) =>
    meldTile.kind === 'number' && meldTile.value === 2 && meldTile.color === runColor);
  const wildcardPosition = getRunWildcardPosition(meld);
  if (
    runColor === null
    || runColor === undefined
    || wildcardTwoIndex < 0
    || wildcardPosition?.index !== wildcardTwoIndex
    || wildcardPosition.index !== 0
    || RUN_SEQUENCE_VALUES[wildcardPosition.start] < 6
  ) return false;

  return tile.kind === 'number'
    && tile.color === runColor
    && tile.value === RUN_SEQUENCE_VALUES[wildcardPosition.start];
}

function canPurifyCanastaByExtending(meld: Meld, candidate: GameState, meldId: string): boolean {
  const updatedMeld = candidate.melds.find((candidateMeld) => candidateMeld.id === meldId);
  return Boolean(updatedMeld && !isPureMeld(meld) && isPureMeld(updatedMeld));
}

function isNaturalRunTwo(meld: Meld, tile: Tile): boolean {
  if (meld.kind !== 'run' || tile.kind !== 'number' || tile.value !== 2) return false;
  const runColor = meld.tiles.find((meldTile) =>
    meldTile.kind === 'number' && meldTile.value !== 2)?.color;
  return runColor !== null && runColor !== undefined && tile.color === runColor;
}

function isActionWild(meld: Meld, tile: Tile): boolean {
  return isWild(tile) && !isNaturalRunTwo(meld, tile);
}

function canSupportCanastaWithWild(state: GameState, meld: Meld, tile: Tile, playerId: number): boolean {
  const team = state.players[playerId].team;
  return state.mode === 'pairs'
    && isActionWild(meld, tile)
    && meld.team === team
    && isPureMeld(meld)
    && (meld.tiles.length === 5 || meld.tiles.length === 6)
    && !state.melds.some((ownMeld) => ownMeld.team === team && isCanasta(ownMeld))
    && state.players.some((player) => player.team !== team && player.deadTaken);
}

function getWildExtensionPenalty(meld: Meld, tile: Tile): number {
  if (!isActionWild(meld, tile)) return 0;
  if (!isCanasta(meld)) return -meld.tiles.length;
  const updatedMeld = { ...meld, tiles: [...meld.tiles, tile] };
  const becomesImpure = isPureMeld(meld) && !isPureMeld(updatedMeld);
  return 100 + Number(becomesImpure) * 100;
}

function canLayRunWithWild(candidate: GameState, allowNonTacticalWildRun: boolean): boolean {
  if (!allowNonTacticalWildRun) return false;
  const meld = candidate.melds[candidate.melds.length - 1];
  if (!meld || meld.kind !== 'run') return false;
  const wildcardIndex = getRunWildcardIndex(meld);
  return wildcardIndex !== null
    && (meld.tiles.length === 3 || (wildcardIndex > 0 && wildcardIndex < meld.tiles.length - 1));
}

function canKeepPairsRunWithWild(state: GameState, candidate: GameState, meldId: string): boolean {
  if (state.mode !== 'pairs') return true;
  const meld = candidate.melds.find((candidateMeld) => candidateMeld.id === meldId);
  if (!meld || meld.kind !== 'run') return true;
  const wildcardIndex = getRunWildcardIndex(meld);
  return wildcardIndex === null
    || meld.tiles.length === 3
    || (wildcardIndex > 0 && wildcardIndex < meld.tiles.length - 1);
}

function findBestMeldExtensionPlan(
  state: GameState,
  playerId: number,
  melds: Meld[],
  hand: Tile[],
  budget: MeldPlanSearchBudget,
  requireRoundClose: boolean,
  requiredTileIds?: ReadonlySet<string>,
  allowCanastaPurification = false,
): MeldExtensionPlan | null {
  let bestPlan: MeldExtensionPlan | null = null;
  const orderedMelds = [...melds]
    .filter((meld) =>
      meld.tiles.length >= 3
      && (meld.tiles.length < 7
        || (allowCanastaPurification
          && meld.kind === 'run'
          && isCanasta(meld)
          && !isPureMeld(meld))))
    .sort((a, b) =>
      Number(isPureMeld(b)) - Number(isPureMeld(a))
      || b.tiles.length - a.tiles.length
      || Number(b.kind === 'run') - Number(a.kind === 'run'));

  for (const meld of orderedMelds) {
    if (budget.remaining <= 0) {
      reportBudgetExhaustion(budget);
      break;
    }
    const visited = new Set<string>();
    let bestPlanForMeld: MeldExtensionPlan | null = null;
    const search = (current: GameState, addedTileIds: string[]): void => {
      if (budget.remaining <= 0) {
        reportBudgetExhaustion(budget);
        return;
      }
      budget.remaining -= 1;

      const currentMeld = current.melds.find((candidateMeld) => candidateMeld.id === meld.id);
      if (!currentMeld) return;
      const closesRound = addedTileIds.length > 0
        && (current.phase === 'round-over'
          || current.phase === 'match-over'
          || (current.players[playerId].hand.length <= 1 && meldActionClosesRound(current, playerId)));
      if (
        addedTileIds.length > 0
        && (!requiredTileIds || addedTileIds.some((tileId) => requiredTileIds.has(tileId)))
        && (!requireRoundClose || closesRound)
        && canKeepPairsRunWithWild(state, current, meld.id)
      ) {
        const plan = {
          meldId: meld.id,
          kind: meld.kind,
          tileIds: addedTileIds,
          targetSize: currentMeld.tiles.length,
          isCanasta: isCanasta(currentMeld),
          isPure: isPureMeld(currentMeld),
          closesRound,
        };
        if (isBetterMeldExtensionPlan(plan, bestPlanForMeld)) bestPlanForMeld = plan;
      }
      if (
        closesRound
        || (isCanasta(currentMeld)
          && !(allowCanastaPurification
            && currentMeld.kind === 'run'
            && !isPureMeld(currentMeld)))
      ) return;

      const visitKey = currentMeld.tiles.map((tile) => tile.id).join(',');
      if (visited.has(visitKey)) return;
      visited.add(visitKey);

      for (const tile of hand) {
        if (addedTileIds.includes(tile.id) || isActionWild(meld, tile)) continue;
        if (!current.players[playerId].hand.some((handTile) => handTile.id === tile.id)) continue;
        if (!mayExtendMeld(currentMeld, tile)) continue;
        if (getCachedMeldKind([...currentMeld.tiles, tile]) !== currentMeld.kind) continue;

        const candidate = tryRuleAction(() => addToMeld(current, playerId, meld.id, [tile.id]));
        if (
          !candidate
          || leavesOnlyRestrictedTile(candidate, playerId)
        ) continue;

        search(candidate, [...addedTileIds, tile.id]);
        if (
          bestPlanForMeld?.isCanasta
          && bestPlanForMeld.isPure
          && (!requireRoundClose || bestPlanForMeld.closesRound)
        ) return;
        if (budget.remaining <= 0) {
          reportBudgetExhaustion(budget);
          return;
        }
      }
    };

    search(state, []);
    const plan = bestPlanForMeld;
    if (!plan) continue;
    const nextBestPlan: MeldExtensionPlan = bestPlan === null || isBetterMeldExtensionPlan(plan, bestPlan)
      ? plan
      : bestPlan;
    bestPlan = nextBestPlan;
    if (nextBestPlan.isCanasta && nextBestPlan.isPure && (!requireRoundClose || nextBestPlan.closesRound)) break;
  }

  return bestPlan;
}

function canRelocateRunWildcard(meld: Meld, tile: Tile, candidateMeld: Meld | undefined): boolean {
  if (isNaturalRunTwo(meld, tile)) return true;
  if (
    meld.kind !== 'run'
    || tile.kind !== 'number'
    || tile.value === 2
    || !meld.tiles.some(isWild)
  ) return false;

  const wildcardPosition = getRunWildcardPosition(meld);
  if (
    wildcardPosition
    && RUN_SEQUENCE_VALUES[wildcardPosition.start + wildcardPosition.index] === tile.value
  ) return true;

  if (!candidateMeld) return false;
  const wildcardIndex = getRunWildcardIndex(candidateMeld);
  return wildcardIndex !== null
    && wildcardIndex > 0
    && wildcardIndex < candidateMeld.tiles.length - 1;
}

function tryRuleAction(action: () => GameState): GameState | null {
  try {
    return action();
  } catch (error) {
    if (error instanceof GameRuleError) return null;
    throw error;
  }
}

function getAllowedComputerMeld(
  state: GameState,
  playerId: number,
  tiles: Tile[],
  hasGuaranteedDeadTakingSequence: boolean,
  hasGuaranteedRoundClosingSequence: boolean,
  availableTiles: Tile[],
  shouldReserveUnneededRunWilds: () => boolean = () => state.mode === 'pairs',
  allowNonTacticalWildRun = state.mode === 'pairs',
): GameState | null {
  const candidate = tryRuleAction(() => layMeld(state, playerId, tiles.map((tile) => tile.id)));
  if (!candidate || leavesOnlyRestrictedTile(candidate, playerId)) return null;
  const closesByPhase = candidate.phase === 'round-over' || candidate.phase === 'match-over';
  let takesDead: boolean | undefined;
  const takesDeadAfterMeld = () => takesDead ??= wildActionTakesDead(state, candidate, playerId);
  let canTakeDead: boolean | undefined;
  const canTakeDeadAfterMeld = () => canTakeDead ??= canTakeDeadAfterMeldSequence(state, candidate, playerId);
  let closesRound: boolean | undefined;
  const closesRoundAfterMeld = () => closesRound ??= canCloseAfterMeldSequence(candidate, playerId);
  let meldClosesRound: boolean | undefined;
  const closesRoundByDiscard = () => meldClosesRound ??= meldActionClosesRound(candidate, playerId);
  const meld = candidate.melds[candidate.melds.length - 1];
  if (
    meld
    && isShortRunWithMultipleWilds(meld)
    && !closesByPhase
    && !takesDeadAfterMeld()
    && !canTakeDeadAfterMeld()
    && !closesRoundByDiscard()
    && !closesRoundAfterMeld()
  ) return null;
  if (
    meld
    && meld.kind === 'run'
    && !isCanasta(meld)
    && hasCheaperAlternativeRun(meld, availableTiles)
    && !takesDeadAfterMeld()
    && !canTakeDeadAfterMeld()
    && !closesRoundByDiscard()
    && !closesRoundAfterMeld()
    && shouldReserveUnneededRunWilds()
  ) return null;
  if (
    hasGuaranteedDeadTakingSequence
    && !closesByPhase
    && !takesDeadAfterMeld()
    && !canTakeDeadAfterMeld()
  ) return null;
  if (
    hasGuaranteedRoundClosingSequence
    && !closesByPhase
    && !closesRoundAfterMeld()
  ) return null;
  if (
    tiles.some(isWild)
    && !closesRoundByDiscard()
    && !takesDeadAfterMeld()
    && !canTakeDeadAfterMeld()
    && !closesRoundAfterMeld()
    && !canLayRunWithWild(candidate, allowNonTacticalWildRun)
  ) return null;
  return candidate;
}

function leavesOnlyRestrictedTile(state: GameState, playerId: number): boolean {
  if (state.phase !== 'play' || state.currentPlayer !== playerId || state.players[playerId].hand.length !== 1) return false;
  return state.players[playerId].hand[0].id === state.restrictedDiscardTileId;
}

export function runComputerTurnSteps(
  state: GameState,
  preferences: AiPreferences = DEFAULT_AI_PREFERENCES,
  random = Math.random,
  playerId = state.currentPlayer,
): GameState[] {
  if (!state.players[playerId]?.aiProfileId || state.currentPlayer !== playerId) return [];
  const previousMeldKindCache = activeMeldKindCache;
  const previousMeldKindCacheStats = activeMeldKindCacheStats;
  const previousCloseSequenceCache = activeCloseSequenceCache;
  const previousTakeDeadSequenceCache = activeTakeDeadSequenceCache;
  const previousCloseSequenceCacheStats = activeCloseSequenceCacheStats;
  const previousTakeDeadSequenceCacheStats = activeTakeDeadSequenceCacheStats;
  const previousMeldHandCache = activeMeldHandCache;
  const previousMeldSequenceStateCache = activeMeldSequenceStateCache;
  activeMeldKindCache = new Map();
  activeMeldKindCacheStats = { hits: 0, misses: 0 };
  activeCloseSequenceCache = new Map();
  activeTakeDeadSequenceCache = new Map();
  activeCloseSequenceCacheStats = { hits: 0, misses: 0 };
  activeTakeDeadSequenceCacheStats = { hits: 0, misses: 0 };
  activeMeldHandCache = new Map();
  activeMeldSequenceStateCache = new Map();
  try {
  const player = state.players[playerId];
  const team = player.team;
  let next = state;
  const steps: GameState[] = [];
  let reserveUnneededRunWilds: boolean | undefined;
  const shouldReserveUnneededRunWilds = () => {
    if (reserveUnneededRunWilds === undefined) {
      const probability = state.mode === 'pairs'
        ? preferences.reserveUnneededRunWildProbabilityForPairs
        : preferences.reserveUnneededRunWildProbability;
      reserveUnneededRunWilds = probability >= 1
        || (probability > 0 && random() < probability);
    }
    return reserveUnneededRunWilds;
  };
  logGameDebug('computer:turn-start', { state: summarizeGameState(state) });
  const applyAction = (description: string, action: (current: GameState) => GameState) => {
    next = action(next);
    steps.push(next);
    logGameDebug('computer:step-applied', { action: description, state: summarizeGameState(next) });
  };
  const hand = next.players[playerId].hand;
  const canLift = next.discard.length > 0 && hand.length + next.discard.length >= 5;
  const discardWindow = Math.min(MAX_DISCARD_TILES_TO_EVALUATE, preferences.discardPileWindow);
  const canEvaluateDiscard = next.phase === 'draw'
    && canLift
    && next.discard.length <= MAX_DISCARD_TILES_TO_EVALUATE;
  const liftedForDead = canEvaluateDiscard
    ? tryRuleAction(() => takeDiscardPile(next, playerId))
    : null;
  const canTakeDeadFromDiscard = liftedForDead !== null
    && canTakeDeadAfterMeldSequence(liftedForDead, liftedForDead, playerId);
  const canCompleteOwnCanastaFromDiscard = liftedForDead !== null
    && canCompleteCanastaOnOwnMeldFromDiscard(next, liftedForDead, playerId, discardWindow, true);
  const canCompleteOwnCanastaFromHand = next.stock.length === 0
    && liftedForDead !== null
    && canCompleteCanastaOnOwnMeldFromDiscard(next, liftedForDead, playerId, discardWindow, true, false);
  const opponentPlayers = next.players.filter((otherPlayer) => otherPlayer.team !== team);
  const opponentMelds = next.melds.filter((meld) => meld.team !== team);
  const opponentNearCut = isOpponentNearCut(opponentMelds, opponentPlayers);
  const ownTeamHasCanasta = next.melds.some((meld) => meld.team === team && isCanasta(meld));
  const canFormCanastaToAvoidCut = canEvaluateDiscard
    && opponentNearCut
    && !ownTeamHasCanasta
    && canFormCanastaWithDiscard(next, playerId);
  const shouldAvoidDiscardPile = canEvaluateDiscard
    && opponentNearCut
    && !ownTeamHasCanasta
    && !canFormCanastaToAvoidCut;
  const hasImmediateLiftReason = canTakeDeadFromDiscard
    || canCompleteOwnCanastaFromDiscard
    || canCompleteOwnCanastaFromHand
    || canFormCanastaToAvoidCut;
  const discardTiles = next.discard.slice(-discardWindow);
  const discardTileIds = new Set(discardTiles.map((tile) => tile.id));
  const discardWildTileIds = new Set(discardTiles.filter(isWild).map((tile) => tile.id));
  const handTileIds = new Set(hand.map((tile) => tile.id));
  const discardWildGain = next.discard.reduce((value, tile) =>
    value + (tile.kind === 'joker'
      ? DISCARD_JOKER_VALUE
      : tile.value === 2 ? DISCARD_WILD_TWO_VALUE : -UNUSED_DISCARD_TILE_PENALTY), 0);
  const canLayOnLiftedHand = (tiles: Tile[]) => liftedForDead !== null
    && tryRuleAction(() => layMeld(liftedForDead, playerId, tiles.map((tile) => tile.id))) !== null;
  const candidateMeldPlan = canEvaluateDiscard && liftedForDead
    ? findBestMeldPlan(
      [...hand, ...discardTiles],
      canLayOnLiftedHand,
      preferences,
      discardTileIds,
      next.discard,
      handTileIds,
    )
    : null;
  const candidateWildMeldPlan = canEvaluateDiscard && liftedForDead && discardWildTileIds.size > 0
    ? findBestMeldPlan(
      [...hand, ...discardTiles],
      canLayOnLiftedHand,
      preferences,
      discardWildTileIds,
      next.discard,
      handTileIds,
    )
    : null;
  const canGainValuableWildFromDiscard = canEvaluateDiscard
    && discardWildGain >= MIN_DISCARD_WILD_GAIN
    && candidateWildMeldPlan !== null;
  const discardPlanAdvantage = canEvaluateDiscard
    && !shouldAvoidDiscardPile
    && !hasImmediateLiftReason
    && next.discard.length >= 5
    ? evaluateDiscardPile(next, playerId, hand, discardTiles, next.discard, preferences)
    : Number.NEGATIVE_INFINITY;
  const canLiftForMeldPotential = discardPlanAdvantage >= MIN_DISCARD_PLAN_ADVANTAGE;
  const handMeldPlan = canEvaluateDiscard && liftedForDead
    ? findBestMeldPlan(hand, canLayOnLiftedHand, preferences)
    : null;
  const longerHandMeld = canEvaluateDiscard && liftedForDead
    ? findBestMeld(hand, canLayOnLiftedHand, preferences)
    : null;
  const candidateExtensionPlan = canEvaluateDiscard && liftedForDead
    ? findBestMeldExtensionPlan(
      liftedForDead,
      playerId,
      liftedForDead.melds.filter((meld) => meld.team === team),
      [...hand, ...discardTiles],
      createMeldPlanSearchBudget(
        MAX_MELD_EXTENSION_PLAN_SEARCH_NODES,
        'meld-extension-plan-search',
        'findBestMeldExtensionPlan (discard pile candidate)',
      ),
      false,
      discardTileIds,
      true,
    )
    : null;
  const handExtensionPlan = canEvaluateDiscard && liftedForDead
    ? findBestMeldExtensionPlan(
      liftedForDead,
      playerId,
      liftedForDead.melds.filter((meld) => meld.team === team),
      hand,
      createMeldPlanSearchBudget(
        MAX_MELD_EXTENSION_PLAN_SEARCH_NODES,
        'meld-extension-plan-search',
        'findBestMeldExtensionPlan (current hand baseline)',
      ),
      false,
      undefined,
      true,
    )
    : null;
  const candidateExtensionValue = candidateExtensionPlan && liftedForDead
    ? getMeldExtensionPlanValue(
      liftedForDead,
      candidateExtensionPlan,
      [...hand, ...discardTiles],
      next.discard,
      handTileIds,
      preferences,
    )
    : Number.NEGATIVE_INFINITY;
  const handExtensionValue = handExtensionPlan && liftedForDead
    ? getMeldExtensionPlanValue(
      liftedForDead,
      handExtensionPlan,
      hand,
      [],
      handTileIds,
      preferences,
    )
    : Number.NEGATIVE_INFINITY;
  const canCloseAfterLift = (candidateMeldPlan !== null || candidateExtensionPlan !== null)
    && liftedForDead !== null
    && canCloseAfterMeldSequence(liftedForDead, playerId);
  const canCloseOnlyAfterLift = canCloseAfterLift
    && !canCloseAfterMeldSequence(next, playerId);
  const bestHandMeldValue = Math.max(
    handMeldPlan?.value ?? Number.NEGATIVE_INFINITY,
    longerHandMeld && longerHandMeld.length > MAX_MELD_CANDIDATE_SIZE
      ? getMeldValue(longerHandMeld, preferences)
      : Number.NEGATIVE_INFINITY,
  );
  const candidateMeldAction = candidateMeldPlan
    && liftedForDead
    && candidateMeldPlan.value >= MIN_DISCARD_MELD_VALUE
    && (
      bestHandMeldValue === Number.NEGATIVE_INFINITY
      || candidateMeldPlan.value >= bestHandMeldValue + MIN_DISCARD_MELD_ADVANTAGE
    )
    && getAllowedComputerMeld(
      liftedForDead,
      playerId,
      candidateMeldPlan.tiles,
      canTakeDeadFromDiscard,
      canCloseAfterLift,
      liftedForDead.players[playerId].hand,
      shouldReserveUnneededRunWilds,
    )
    ? {
      kind: 'lay' as const,
      tileIds: candidateMeldPlan.tiles.map((tile) => tile.id),
      value: candidateMeldPlan.value,
    }
    : null;
  const candidateExtensionMeld = candidateExtensionPlan && liftedForDead
    ? liftedForDead.melds.find((meld) => meld.id === candidateExtensionPlan.meldId)
    : undefined;
  const candidateExtensionPurifiesCanasta = Boolean(
    candidateExtensionMeld
    && isCanasta(candidateExtensionMeld)
    && candidateExtensionPlan?.isPure,
  );
  const candidateExtensionAction = candidateExtensionPlan
    && candidateExtensionMeld
    && candidateExtensionValue >= MIN_DISCARD_MELD_VALUE
    && (handExtensionValue === Number.NEGATIVE_INFINITY
      || candidateExtensionValue > handExtensionValue)
    && (!isCanasta(candidateExtensionMeld)
      || candidateExtensionPurifiesCanasta
      || candidateExtensionPlan.closesRound)
    ? {
      kind: 'extend' as const,
      meldId: candidateExtensionPlan.meldId,
      tileIds: candidateExtensionPlan.tileIds,
      value: candidateExtensionValue,
    }
    : null;
  const candidateMeldActions = [candidateMeldAction, candidateExtensionAction]
    .filter((action): action is DiscardMeldActionPlan => action !== null);
  const bestDiscardMeldAction = candidateMeldActions.reduce<DiscardMeldActionPlan | null>(
    (best, action) => !best
      || action.value > best.value
      || (action.value === best.value && action.kind === 'extend')
      ? action
      : best,
    null,
  );
  const canCompleteWorthwhileMeld = bestDiscardMeldAction !== null;
  const canFormCanastaFromLiftedHand = liftedForDead !== null
    && canFormCanastaFromHand(liftedForDead.players[playerId].hand);
  const hasCanastaAfterLift = ownTeamHasCanasta
    || canCompleteOwnCanastaFromDiscard
    || canCompleteOwnCanastaFromHand
    || canFormCanastaFromLiftedHand;
  const emptyStockLiftValue = next.stock.length === 0 && liftedForDead !== null
    ? evaluateEmptyStockDiscardPile(
      next,
      liftedForDead,
      playerId,
      hand,
      next.discard,
      preferences,
      hasCanastaAfterLift,
      ownTeamHasCanasta,
      canTakeDeadFromDiscard,
      canCloseAfterLift,
      shouldReserveUnneededRunWilds,
    )
    : Number.NEGATIVE_INFINITY;
  const canLiftForEmptyStockScore = emptyStockLiftValue > 0;
  const shouldEvaluateOwnMelds = canEvaluateDiscard
    && !shouldAvoidDiscardPile
    && !canCompleteWorthwhileMeld
    && !canCompleteOwnCanastaFromDiscard
    && !canGainValuableWildFromDiscard
    && !canLiftForMeldPotential
    && (preferences.ownMeldDiscardPileEvaluationProbability >= 1
      || (preferences.ownMeldDiscardPileEvaluationProbability > 0
        && random() < preferences.ownMeldDiscardPileEvaluationProbability));
  const shouldLift = !shouldAvoidDiscardPile && (
    canTakeDeadFromDiscard
    || canCompleteOwnCanastaFromDiscard
    || canCompleteOwnCanastaFromHand
    || canFormCanastaToAvoidCut
    || canCloseOnlyAfterLift
    || (next.stock.length === 0
      ? canLiftForEmptyStockScore
      : canCompleteWorthwhileMeld
        || canGainValuableWildFromDiscard
        || canLiftForMeldPotential
        || (shouldEvaluateOwnMelds && canExtendMeldWithDiscard(next, playerId, discardWindow))));
  let plannedDiscardAction = shouldLift
    && canCompleteWorthwhileMeld
    && !canTakeDeadFromDiscard
    && !canCloseOnlyAfterLift
    && !canCloseAfterLift
    && !canFormCanastaToAvoidCut
    ? bestDiscardMeldAction
    : null;

  if (next.phase === 'draw') {
    if (next.stock.length === 0) {
      if (shouldLift) applyAction('levantar-pozo', (current) => takeDiscardPile(current, playerId));
      else applyAction('terminar-mano-por-monton-vacio', (current) => finishEmptyStock(current, playerId));
    } else if (shouldLift) {
      applyAction('levantar-pozo', (current) => takeDiscardPile(current, playerId));
    } else {
      applyAction('robar-del-monton', (current) => drawFromStock(current, playerId));
    }
    logGameDebug('computer:draw-decision', {
      shouldLift,
      discardPlanAdvantage,
      stockCount: state.stock.length,
      discardCount: state.discard.length,
      action: steps[steps.length - 1]?.phase === 'round-over' ? 'terminar-mano' : shouldLift ? 'levantar-pozo' : 'robar-del-monton',
    });
  }

  if (next.phase === 'opening-choice' && next.currentPlayer === playerId) {
    logGameDebug('computer:opening-decision', { action: 'conservar-ficha-inicial' });
    applyAction('conservar-ficha-inicial', (current) => keepOpeningDraw(current, playerId));
  }

  let retainedForManipulation: Set<string> | null = null;
  let plannedMeldExtension: MeldExtensionPlan | null = null;
  const meldExtensionPlanBudget = createMeldPlanSearchBudget(
    MAX_MELD_EXTENSION_PLAN_SEARCH_NODES,
    'meld-extension-plan-search',
    'runComputerTurnSteps (planned meld extension)',
  );
  while (next.phase === 'play' && next.currentPlayer === playerId) {
    const currentHand = next.players[playerId].hand;
    const ownMelds = next.melds.filter((meld) => meld.team === team);
    const canCompleteOwnCanastaWithCurrentHand = state.stock.length === 0
      && canCompleteCanastaOnOwnMeldFromDiscard(next, next, playerId, discardWindow, true, false);
    const hasGuaranteedDeadTakingSequence = canTakeDeadAfterMeldSequence(next, next, playerId);
    const hasGuaranteedRoundClosingSequence = canCloseAfterMeldSequence(next, playerId);
    const hasGuaranteedMeldSequence = hasGuaranteedDeadTakingSequence || hasGuaranteedRoundClosingSequence;
    const reservedForManipulation = new Set<string>();
    const shouldPreservePureRun = (meld: Meld) =>
      preferences.manipulateOpponentOnSinglePlay
      && next.mode === 'individual'
      && meld.kind === 'run'
      && meld.tiles.length === 4
      && isPureMeld(meld)
      && !canCompleteOwnCanastaWithCurrentHand
      && !hasGuaranteedDeadTakingSequence
      && !hasGuaranteedRoundClosingSequence;
    if (plannedDiscardAction) {
      const action = plannedDiscardAction;
      plannedDiscardAction = null;
      const plannedCandidate = action.kind === 'lay'
        ? (() => {
          const tilesToPlay = action.tileIds
            .map((tileId) => currentHand.find((tile) => tile.id === tileId))
            .filter((tile): tile is Tile => tile !== undefined);
          return tilesToPlay.length === action.tileIds.length
            ? getAllowedComputerMeld(
              next,
              playerId,
              tilesToPlay,
              hasGuaranteedDeadTakingSequence,
              hasGuaranteedRoundClosingSequence,
              currentHand,
              shouldReserveUnneededRunWilds,
              true,
            )
            : null;
        })()
        : tryRuleAction(() => addToMeld(next, playerId, action.meldId, action.tileIds));
      if (plannedCandidate) {
        if (
          !leavesOnlyRestrictedTile(plannedCandidate, playerId)
          && (action.kind !== 'extend'
            || canKeepPairsRunWithWild(next, plannedCandidate, action.meldId))
        ) {
          next = plannedCandidate;
          steps.push(next);
          const description = action.kind === 'lay'
            ? 'bajar-juego-del-pozo'
            : 'extender-juego-del-pozo';
          logGameDebug('computer:meld-decision', {
            action: description,
            meldId: action.kind === 'extend' ? action.meldId : undefined,
            tileIds: action.tileIds,
          });
          logGameDebug('computer:step-applied', { action: description, state: summarizeGameState(next) });
          continue;
        }
      }
    }
    const prioritizeDeadTakingWilds = hasGuaranteedDeadTakingSequence && currentHand.some(isWild);
    const extendMelds = (
      meldsToTry: Meld[],
      isPreferredExtension: (meld: Meld, tile: Tile, candidate: GameState) => boolean = () => true,
      allowPenalizedCanastaWilds = true,
      preferredTileIds?: ReadonlySet<string>,
    ): boolean => {
      const availableExtensionHand = currentHand.filter((tile) =>
        !reservedForManipulation.has(tile.id)
        && (!retainedForManipulation
          || canCompleteOwnCanastaWithCurrentHand
          || !retainedForManipulation.has(tile.id)));
      const extensionHand = preferredTileIds
        ? availableExtensionHand.filter((tile) => preferredTileIds.has(tile.id))
        : availableExtensionHand;
      const meldSupportCache = new Map<Meld, boolean>();
      const meldPenaltyCache = new Map<Meld, number>();
      const tileSupportCache = new Map<Meld, Map<Tile, boolean>>();
      const tilePenaltyCache = new Map<Meld, Map<Tile, number>>();
      const supportsCanastaWithWild = (meld: Meld, tile: Tile) => {
        let supportByTile = tileSupportCache.get(meld);
        if (!supportByTile) {
          supportByTile = new Map();
          tileSupportCache.set(meld, supportByTile);
        }
        const cached = supportByTile.get(tile);
        if (cached !== undefined) return cached;
        const supports = canSupportCanastaWithWild(next, meld, tile, playerId);
        supportByTile.set(tile, supports);
        return supports;
      };
      const getTilePenalty = (meld: Meld, tile: Tile) => {
        let penaltyByTile = tilePenaltyCache.get(meld);
        if (!penaltyByTile) {
          penaltyByTile = new Map();
          tilePenaltyCache.set(meld, penaltyByTile);
        }
        const cached = penaltyByTile.get(tile);
        if (cached !== undefined) return cached;
        const penalty = getWildExtensionPenalty(meld, tile);
        penaltyByTile.set(tile, penalty);
        return penalty;
      };
      const canSupportMeld = (meld: Meld) => {
        const cached = meldSupportCache.get(meld);
        if (cached !== undefined) return cached;
        const supports = extensionHand.some((tile) =>
          supportsCanastaWithWild(meld, tile)
          && mayExtendMeld(meld, tile)
          && getCachedMeldKind([...meld.tiles, tile]) === meld.kind);
        meldSupportCache.set(meld, supports);
        return supports;
      };
      const getMeldPenalty = (meld: Meld) => {
        const cached = meldPenaltyCache.get(meld);
        if (cached !== undefined) return cached;
        const penalties = extensionHand
          .filter((tile) => mayExtendMeld(meld, tile) && getCachedMeldKind([...meld.tiles, tile]) === meld.kind)
          .map((tile) => getTilePenalty(meld, tile));
        const penalty = penalties.length ? Math.min(...penalties) : Number.POSITIVE_INFINITY;
        meldPenaltyCache.set(meld, penalty);
        return penalty;
      };
      const sortedMelds = prioritizeDeadTakingWilds
        ? [...meldsToTry].sort((a, b) => {
          const penaltyA = getMeldPenalty(a);
          const penaltyB = getMeldPenalty(b);
          return penaltyA === penaltyB ? 0 : penaltyA - penaltyB;
        })
        : meldsToTry;
      const orderedMelds = sortedMelds.some(canSupportMeld)
        ? [...sortedMelds].sort((a, b) => {
          const supportsA = canSupportMeld(a);
          const supportsB = canSupportMeld(b);
          const supportDifference = Number(supportsB) - Number(supportsA);
          if (supportDifference !== 0) return supportDifference;
          if (!supportsA || !supportsB) return 0;
          return Number(b.kind === 'run') - Number(a.kind === 'run');
        })
        : sortedMelds;

      for (const meld of orderedMelds) {
        const preservePureCanastas = preferences.manipulateOpponentOnSinglePlay
          && next.mode === 'individual';
        if (shouldPreservePureRun(meld)) continue;
        const meldHand = canCompleteOwnCanastaWithCurrentHand
          ? [...extensionHand].sort((a, b) => tilePoints(b) - tilePoints(a))
          : next.mode === 'pairs' && meld.kind === 'run'
          ? [...extensionHand].sort((a, b) =>
            Number(isWild(a)) - Number(isWild(b)))
          : canSupportMeld(meld)
          ? [...extensionHand].sort((a, b) => Number(supportsCanastaWithWild(meld, b)) - Number(supportsCanastaWithWild(meld, a)))
          : prioritizeDeadTakingWilds
            ? [...extensionHand].sort((a, b) => getTilePenalty(meld, a) - getTilePenalty(meld, b))
            : extensionHand;
        for (const tile of meldHand) {
          if (!mayExtendMeld(meld, tile)) continue;
          if (getCachedMeldKind([...meld.tiles, tile]) !== meld.kind) continue;
          const candidate = tryRuleAction(() => addToMeld(next, playerId, meld.id, [tile.id]));
          if (!candidate || leavesOnlyRestrictedTile(candidate, playerId)) continue;

          const meldIsCanasta = isCanasta(meld);
          const actionIsWild = isActionWild(meld, tile);
          const candidateMeld = candidate.melds.find((candidateMeld) => candidateMeld.id === meld.id);
          const candidateMeldIsCanasta = Boolean(candidateMeld && isCanasta(candidateMeld));
          const canCompleteCanastaWithCandidate = candidateMeldIsCanasta
            || Boolean(candidateMeld && canExtendMeldWithDiscardTiles(
              candidateMeld,
              candidate.players[playerId].hand,
              7 - candidateMeld.tiles.length,
              () => true,
            ));
          const candidateMeldIsPureCanasta = Boolean(
            candidateMeld
            && candidateMeldIsCanasta
            && isPureMeld(candidateMeld),
          );
          if (preservePureCanastas && meldIsCanasta && isPureMeld(meld) && actionIsWild) continue;
          if (
            preservePureCanastas
            && actionIsWild
            && candidateMeldIsCanasta
            && !candidateMeldIsPureCanasta
            && !canCompleteOwnCanastaWithCurrentHand
          ) {
            const takesDead = canTakeDeadAfterMeldSequence(next, candidate, playerId);
            const closesRound = meldActionClosesRound(candidate, playerId);
            if (!takesDead && !closesRound) continue;
          }
          if (
            actionIsWild
            && !meldIsCanasta
            && candidateMeldIsCanasta
          ) {
            next = candidate;
            steps.push(next);
            logGameDebug('computer:meld-decision', { action: 'agregar-a-juego', meldId: meld.id, tileIds: [tile.id] });
            logGameDebug('computer:step-applied', { action: 'agregar-a-juego', state: summarizeGameState(next) });
            return true;
          }
          let preferredExtension: boolean | undefined;
          const isPreferred = () => preferredExtension ??= isPreferredExtension(meld, tile, candidate);
          let canSupportWithWild: boolean | undefined;
          const supportsCanastaWithWild = () => canSupportWithWild ??= canSupportCanastaWithWild(next, meld, tile, playerId);
          let canTakeDeadAfterCandidate: boolean | undefined;
          const canTakeDeadAfterThisMeld = () => canTakeDeadAfterCandidate
            ??= canTakeDeadAfterMeldSequence(next, candidate, playerId);
          let closesRound: boolean | undefined;
          const closesRoundAfterThisMeld = () => closesRound ??= meldActionClosesRound(candidate, playerId);
          let takesDead: boolean | undefined;
          const takesDeadAfterThisMeld = () => takesDead ??= wildActionTakesDead(next, candidate, playerId);

          if (meld.kind === 'run' && isWild(tile) && !canCompleteCanastaWithCandidate) {
            const takesDead = takesDeadAfterThisMeld();
            const canTakeDead = canTakeDeadAfterThisMeld();
            const closesRound = closesRoundAfterThisMeld();
            const canCloseRound = canCloseAfterMeldSequence(candidate, playerId);
            if (
              !takesDead
              && !canTakeDead
              && !closesRound
              && !canCloseRound
              && shouldReserveUnneededRunWilds()
            ) continue;
          }
          if (
            !allowPenalizedCanastaWilds
            && prioritizeDeadTakingWilds
            && meldIsCanasta
            && actionIsWild
            && !isPreferred()
          ) continue;
          if (
            meldIsCanasta
            && !isPreferred()
            && !(hasGuaranteedDeadTakingSequence && canTakeDeadAfterThisMeld())
          ) continue;
          if (
            !canRelocateRunWildcard(meld, tile, candidateMeld)
            && !supportsCanastaWithWild()
            && !canKeepPairsRunWithWild(next, candidate, meld.id)
            && !canTakeDeadAfterThisMeld()
            && !closesRoundAfterThisMeld()
          ) continue;
          if (
            actionIsWild
            && !supportsCanastaWithWild()
            && hasGuaranteedRoundClosingSequence
            && !meldIsCanasta
            && !closesRoundAfterThisMeld()
            && !takesDeadAfterThisMeld()
            && !canTakeDeadAfterThisMeld()
            && !candidateMeldIsCanasta
          ) continue;
          if (
            actionIsWild
            && !supportsCanastaWithWild()
            && !closesRoundAfterThisMeld()
            && !takesDeadAfterThisMeld()
            && !canTakeDeadAfterThisMeld()
            && !candidateMeldIsCanasta
            && !(hasGuaranteedRoundClosingSequence && canCloseAfterMeldSequence(candidate, playerId))
          ) continue;
          next = candidate;
          steps.push(next);
          logGameDebug('computer:meld-decision', { action: 'agregar-a-juego', meldId: meld.id, tileIds: [tile.id] });
          logGameDebug('computer:step-applied', { action: 'agregar-a-juego', state: summarizeGameState(next) });
          return true;
        }
      }
      return false;
    };

    const canastaMelds = ownMelds.filter(isCanasta);
    const nonCanastaMelds = ownMelds.filter((meld) => !isCanasta(meld));
    const isPreferredCanastaExtension = (meld: Meld, tile: Tile, candidate: GameState) =>
      canPurifyCanastaByExtending(meld, candidate, meld.id)
      || canHelpPurifyRunCanasta(meld, tile);
    const ownTeamHasCanastaNow = canastaMelds.length > 0;
    const canUseWildMeldAtEmptyStock = state.stock.length === 0
      && ownTeamHasCanastaNow
      && !hasGuaranteedDeadTakingSequence
      && !hasGuaranteedRoundClosingSequence;
    const isAllowedMeld = (tiles: Tile[]) => getAllowedComputerMeld(
      next,
      playerId,
      tiles,
      hasGuaranteedDeadTakingSequence,
      hasGuaranteedRoundClosingSequence,
      currentHand,
      shouldReserveUnneededRunWilds,
      true,
    ) !== null || (
      canUseWildMeldAtEmptyStock
      && !(
        getCachedMeldKind(tiles) === 'run'
        && isShortRunWithMultipleWilds({ kind: 'run', tiles })
      )
      && !(
        getCachedMeldKind(tiles) === 'run'
        && hasCheaperAlternativeRun({ id: 'candidate', kind: 'run', tiles, team }, currentHand)
        && shouldReserveUnneededRunWilds()
        && !isCanasta({ id: 'candidate', kind: 'run', tiles, team })
      )
      && tryRuleAction(() => layMeld(next, playerId, tiles.map((tile) => tile.id))) !== null
    );
    const bestMeldForCurrentHand = state.stock.length === 0 && ownTeamHasCanastaNow
      ? findBestMeld(
        currentHand,
        isAllowedMeld,
        preferences,
        currentHand.length > 14
          ? createMeldPlanSearchBudget(MAX_LARGE_HAND_MELD_SEARCH_NODES, 'large-hand-meld-search', 'findBestMeld (canasta prioritization)')
          : undefined,
      )
      : null;
    const prioritizeNewMeld = bestMeldForCurrentHand !== null;
    if (
      !prioritizeNewMeld
      && extendMelds(canastaMelds, isPreferredCanastaExtension, false)
    ) continue;

    if (prioritizeDeadTakingWilds || (hasGuaranteedDeadTakingSequence && !hasGuaranteedRoundClosingSequence)) {
      plannedMeldExtension = null;
    } else {
      if (!plannedMeldExtension && meldExtensionPlanBudget.remaining > 0) {
        const extensionPlanningHand = canCompleteOwnCanastaWithCurrentHand
          ? currentHand.filter((tile) => !isWild(tile))
          : currentHand;
        plannedMeldExtension = findBestMeldExtensionPlan(
          next,
          playerId,
          nonCanastaMelds,
          extensionPlanningHand,
          meldExtensionPlanBudget,
          hasGuaranteedRoundClosingSequence,
        );
      }
      if (plannedMeldExtension) {
        const extensionPlan = plannedMeldExtension;
        const plannedMeld = nonCanastaMelds.find((meld) => meld.id === extensionPlan.meldId);
        const plannedTileId = extensionPlan.tileIds[0];
        const didExtend = plannedMeld && plannedTileId
          ? extendMelds(
            [plannedMeld],
            () => true,
            true,
            new Set([plannedTileId]),
          )
          : false;
        if (didExtend) {
          extensionPlan.tileIds.shift();
          if (extensionPlan.tileIds.length === 0) plannedMeldExtension = null;
          continue;
        }
        const batchExtension = plannedMeld
          && extensionPlan.tileIds.length > 1
          && next.mode === 'pairs'
          && plannedMeld.kind === 'run'
          && plannedMeld.tiles.some(isWild)
          ? tryRuleAction(() => addToMeld(
            next,
            playerId,
            plannedMeld.id,
            extensionPlan.tileIds,
          ))
          : null;
        if (
          plannedMeld
          && batchExtension
          && !leavesOnlyRestrictedTile(batchExtension, playerId)
          && canKeepPairsRunWithWild(next, batchExtension, plannedMeld.id)
        ) {
          next = batchExtension;
          steps.push(next);
          logGameDebug('computer:meld-decision', {
            action: 'agregar-a-escalera-en-bloque',
            meldId: plannedMeld.id,
            tileIds: extensionPlan.tileIds,
          });
          logGameDebug('computer:step-applied', {
            action: 'agregar-a-escalera-en-bloque',
            state: summarizeGameState(next),
          });
          continue;
        }
        if (plannedMeld && shouldPreservePureRun(plannedMeld)) {
          for (const tileId of extensionPlan.tileIds) reservedForManipulation.add(tileId);
        }
        plannedMeldExtension = null;
      }
    }

    if (prioritizeDeadTakingWilds) {
      if (extendMelds(ownMelds, (meld, tile, candidate) =>
        !isCanasta(meld) || isPreferredCanastaExtension(meld, tile, candidate))) continue;
    } else if (extendMelds(nonCanastaMelds)) {
      continue;
    }

    const naturalCanasta = findBestMeld(
      currentHand,
      (tiles) => tiles.length >= 7
        && isNaturalMeld(tiles)
        && isAllowedMeld(tiles),
      preferences,
      currentHand.length > 14
        ? createMeldPlanSearchBudget(MAX_LARGE_HAND_MELD_SEARCH_NODES, 'large-hand-meld-search', 'findBestMeld (natural canasta)')
        : undefined,
    );
    if (naturalCanasta) {
      const candidate = tryRuleAction(() => layMeld(
        next,
        playerId,
        naturalCanasta.map((tile) => tile.id),
      ));
      if (candidate) {
        next = candidate;
        steps.push(next);
        logGameDebug('computer:meld-decision', {
          action: 'bajar-canasta-pura-del-atril',
          tileIds: naturalCanasta.map((tile) => tile.id),
        });
        logGameDebug('computer:step-applied', { action: 'bajar-canasta-pura-del-atril', state: summarizeGameState(next) });
        continue;
      }
    }
    if (
      !hasGuaranteedMeldSequence
      && !(state.stock.length === 0 && canCompleteOwnCanastaFromHand)
      && retainedForManipulation === null
      && next.mode === 'individual'
      && preferences.manipulateOpponentOnSinglePlay
      && currentHand.length < LARGE_HAND_MELD_THRESHOLD
    ) {
      const retained = findMeldToRetain(
        currentHand,
        (tiles) => tryRuleAction(() => layMeld(next, playerId, tiles.map((tile) => tile.id))) !== null,
        isAllowedMeld,
        preferences,
        currentHand.length > 14
          ? createMeldPlanSearchBudget(MAX_RETAINED_MELD_SEARCH_NODES, 'retained-meld-search', 'findMeldToRetain')
          : undefined,
      );
      if (retained) {
        retainedForManipulation = new Set(retained.map((tile) => tile.id));
        logGameDebug('computer:meld-decision', {
          action: 'retener-juego-para-manipular',
          tileIds: retained.map((tile) => tile.id),
        });
      }
    }
    const availableHand = currentHand.filter((tile) =>
      !reservedForManipulation.has(tile.id)
      && !retainedForManipulation?.has(tile.id));
    const naturalMeld = availableHand.length >= LARGE_HAND_MELD_THRESHOLD
      ? findBestMeld(
        preferences.manipulateOpponentOnSinglePlay
          ? [...availableHand].sort((a, b) =>
            (a.color ?? '').localeCompare(b.color ?? '') || a.value - b.value)
          : availableHand,
        (tiles) => isNaturalMeld(tiles) && isAllowedMeld(tiles),
        preferences,
        createMeldPlanSearchBudget(
          preferences.manipulateOpponentOnSinglePlay
            ? MAX_LARGE_HAND_MELD_SEARCH_NODES * 10
            : MAX_LARGE_HAND_MELD_SEARCH_NODES,
          'large-hand-meld-search',
          'findBestMeld (natural meld from large hand)',
        ),
      )
      : null;
    const naturalMeldToLay = naturalMeld ? getCentralRunMeld(naturalMeld) : null;
    if (naturalMeldToLay && isAllowedMeld(naturalMeldToLay)) {
      const candidate = tryRuleAction(() => layMeld(
        next,
        playerId,
        naturalMeldToLay.map((tile) => tile.id),
      ));
      if (candidate) {
        next = candidate;
        steps.push(next);
        logGameDebug('computer:meld-decision', {
          action: 'bajar-juego-natural-por-atril-grande',
          tileIds: naturalMeldToLay.map((tile) => tile.id),
        });
        logGameDebug('computer:step-applied', { action: 'bajar-juego-natural-por-atril-grande', state: summarizeGameState(next) });
        continue;
      }
    }
    const bestMeldDoesNotUseReservedTiles = bestMeldForCurrentHand
      && bestMeldForCurrentHand.every((tile) => !reservedForManipulation.has(tile.id));
    const best = bestMeldDoesNotUseReservedTiles
      ? bestMeldForCurrentHand
      : findBestMeld(
        availableHand,
        isAllowedMeld,
        preferences,
        availableHand.length > 14
          ? createMeldPlanSearchBudget(MAX_LARGE_HAND_MELD_SEARCH_NODES, 'large-hand-meld-search', 'findBestMeld (best meld)')
          : undefined,
      );
    if (best) {
      const layMeldProbability = prioritizeNewMeld
        ? 1
        : next.mode === 'pairs'
          ? preferences.layMeldProbabilityForPairs
          : preferences.layMeldProbability;
      const candidate = tryRuleAction(() => layMeld(next, playerId, best.map((tile) => tile.id)));
      if (!candidate || leavesOnlyRestrictedTile(candidate, playerId)) break;
      const closesRound = meldActionClosesRound(candidate, playerId);
      if (
        !hasGuaranteedMeldSequence
        && !closesRound
        && layMeldProbability < 1
        && random() >= layMeldProbability
      ) break;
      next = candidate;
      steps.push(next);
      logGameDebug('computer:meld-decision', { action: 'bajar-juego', tileIds: best.map((tile) => tile.id) });
      logGameDebug('computer:step-applied', { action: 'bajar-juego', state: summarizeGameState(next) });
      continue;
    }

    if (extendMelds(ownMelds.filter((meld) => isCanasta(meld)))) continue;
    break;
  }

  if (next.phase === 'play' && next.currentPlayer === playerId && next.players[playerId].hand.length > 0) {
    const tile = chooseDiscard(next.players[playerId].hand, next.restrictedDiscardTileId, {
      opponentMelds: next.melds.filter((meld) => meld.team !== team),
      opponentPlayers: next.players.filter((otherPlayer) => otherPlayer.team !== team),
      discardPile: next.discard,
      preferences,
    });
    logGameDebug('computer:discard-decision', { tileId: tile.id, color: tile.color, value: tile.value, kind: tile.kind });
    applyAction('descartar', (current) => discardTile(current, playerId, tile.id));
  }
  logGameDebug('computer:turn-plan-complete', {
    stepCount: steps.length,
    noProgress: steps.length === 0 && state.currentPlayer === playerId && state.phase !== 'round-over' && state.phase !== 'match-over',
    meldKindCache: activeMeldKindCacheStats,
    closeSequenceCacheSize: activeCloseSequenceCache?.size,
    takeDeadSequenceCacheSize: activeTakeDeadSequenceCache?.size,
    closeSequenceCache: activeCloseSequenceCacheStats,
    takeDeadSequenceCache: activeTakeDeadSequenceCacheStats,
    meldHandCacheSize: activeMeldHandCache?.size,
    meldSequenceStateCacheSize: activeMeldSequenceStateCache?.size,
    state: summarizeGameState(next),
  });
  return steps;
  } finally {
    activeMeldKindCache = previousMeldKindCache;
    activeMeldKindCacheStats = previousMeldKindCacheStats;
    activeCloseSequenceCache = previousCloseSequenceCache;
    activeTakeDeadSequenceCache = previousTakeDeadSequenceCache;
    activeCloseSequenceCacheStats = previousCloseSequenceCacheStats;
    activeTakeDeadSequenceCacheStats = previousTakeDeadSequenceCacheStats;
    activeMeldHandCache = previousMeldHandCache;
    activeMeldSequenceStateCache = previousMeldSequenceStateCache;
  }
}

export function runComputerTurn(
  state: GameState,
  preferences: AiPreferences = DEFAULT_AI_PREFERENCES,
  random = Math.random,
  playerId = state.currentPlayer,
): GameState {
  const steps = runComputerTurnSteps(state, preferences, random, playerId);
  return steps.length ? steps[steps.length - 1] : state;
}