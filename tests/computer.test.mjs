import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createGame as createGameWithRandomStarter, getMeldKind, isCanasta, isPureMeld } from '../.test-build/game.js';
import { AI_PROFILES, DEFAULT_AI_PREFERENCES } from '../.test-build/aiProfiles.js';
import { chooseDiscard, findBestMeld, runComputerTurn, runComputerTurnSteps } from '../.test-build/computer.js';
import { setGameDebugEnabled } from '../.test-build/diagnostics.js';

const tile = (id, color, value, kind = 'number') => ({ id, color, value, kind });
const createGame = (target = 2000, random = Math.random, scores = [0, 0], round = 1, starter = 0, mode = 'individual') =>
  createGameWithRandomStarter(target, random, scores, round, starter, undefined, mode);
const runWildPreferences = (probability = 1) => ({
  ...DEFAULT_AI_PREFERENCES,
  layMeldProbability: 1,
  layMeldProbabilityForPairs: 1,
  reserveUnneededRunWildProbability: probability,
  reserveUnneededRunWildProbabilityForPairs: probability,
});
const computerState = ({ hand, melds = [], stock = [], discard = [], deadTaken = false, deadPiles = [[], []], opponentHand, opponentDeadTaken = false, phase = 'draw', restrictedDiscardTileId = null, mode = 'individual', target = 2000 }) => {
  const initial = createGame(target, () => 0.5, [0, 0], 1, 0, mode);
  const players = [...initial.players];
  players[1] = { ...players[1], hand, deadTaken };
  players[0] = { ...players[0], hand: opponentHand ?? players[0].hand, deadTaken: opponentDeadTaken };
  return { ...initial, players, melds, stock, discard, phase, currentPlayer: 1, deadPiles, restrictedDiscardTileId };
};
const dataYellowCanastaScenario = () => {
  const number = (id, color, value) => tile(id, color, value);
  const joker = (id) => tile(id, null, 0, 'joker');
  const meld = (id, kind, team, tiles) => ({ id, kind, team, tiles });
  const run = (id, team, color, values) => meld(
    id,
    'run',
    team,
    values.map((value, index) => number(`${id}-${index}`, color, value)),
  );
  const initial = computerState({
    hand: [
      number('yellow-3-1', 'yellow', 3),
      number('yellow-4-1', 'yellow', 4),
      number('green-12-0', 'green', 12),
      number('blue-8-1', 'blue', 8),
      number('yellow-11-0', 'yellow', 11),
      number('green-3-1', 'green', 3),
      number('blue-4-1', 'blue', 4),
      number('green-11-0', 'green', 11),
      number('green-4-1', 'green', 4),
      number('blue-9-0', 'blue', 9),
      number('yellow-6-1', 'yellow', 6),
    ],
    stock: [number('yellow-12-0', 'yellow', 12), number('yellow-5-0', 'yellow', 5)],
    discard: [
      number('green-1-0', 'green', 1),
      number('green-7-0', 'green', 7),
      number('yellow-4-0', 'yellow', 4),
    ],
    deadTaken: true,
    deadPiles: [[
      number('yellow-10-0', 'yellow', 10),
      number('blue-3-1', 'blue', 3),
      number('blue-7-1', 'blue', 7),
      number('blue-2-0', 'blue', 2),
      number('yellow-1-0', 'yellow', 1),
      number('yellow-10-1', 'yellow', 10),
      number('yellow-11-1', 'yellow', 11),
      number('red-12-1', 'red', 12),
      number('yellow-13-0', 'yellow', 13),
      number('yellow-5-1', 'yellow', 5),
      number('green-5-0', 'green', 5),
    ], []],
    phase: 'draw',
    mode: 'pairs',
  });
  const players = initial.players.map((player) => {
    if (player.id === 0) return {
      ...player,
      name: 'Vos',
      hand: [number('yellow-3-0', 'yellow', 3), number('red-7-0', 'red', 7)],
      deadTaken: false,
    };
    if (player.id === 1) return {
      ...player,
      name: 'Data',
      aiProfileId: 'data',
      indirectDead: true,
      playedAfterDead: false,
    };
    if (player.id === 2) return {
      ...player,
      name: 'Computadora',
      aiProfileId: 'computer',
      hand: [number('yellow-12-1', 'yellow', 12), number('red-12-0', 'red', 12)],
      deadTaken: false,
    };
    return {
      ...player,
      name: 'Robot',
      aiProfileId: 'robot',
      hand: [number('red-13-1', 'red', 13), number('yellow-9-1', 'yellow', 9), number('red-11-0', 'red', 11)],
      deadTaken: false,
    };
  });
  return {
    ...initial,
    players,
    melds: [
      meld('meld-1-0', 'run', 0, [
        number('blue-1-0', 'blue', 1), joker('joker-b'), number('blue-3-0', 'blue', 3),
        number('blue-4-0', 'blue', 4), number('blue-5-0', 'blue', 5), number('blue-6-0', 'blue', 6),
      ]),
      meld('meld-1-1', 'leg', 0, [
        number('yellow-13-1', 'yellow', 13), number('red-13-0', 'red', 13), number('green-13-1', 'green', 13),
      ]),
      meld('meld-1-2', 'run', 0, [
        number('red-1-1', 'red', 1), joker('joker-a'), number('red-3-0', 'red', 3),
        number('red-4-1', 'red', 4), number('red-5-1', 'red', 5),
      ]),
      meld('meld-1-3', 'leg', 1, [
        number('green-6-0', 'green', 6), number('red-6-0', 'red', 6), number('blue-6-1', 'blue', 6),
      ]),
      meld('meld-1-4', 'run', 1, [
        number('red-4-0', 'red', 4), number('red-5-0', 'red', 5), number('yellow-2-1', 'yellow', 2),
        number('red-7-1', 'red', 7),
      ]),
      meld('meld-1-5', 'run', 1, [
        number('green-11-1', 'green', 11), number('green-2-0', 'green', 2), number('green-13-0', 'green', 13),
      ]),
      meld('meld-1-6', 'run', 1, [
        number('yellow-2-0', 'yellow', 2), number('blue-10-0', 'blue', 10), number('blue-11-1', 'blue', 11),
        number('blue-12-1', 'blue', 12), number('blue-13-1', 'blue', 13),
      ]),
      meld('meld-1-7', 'leg', 0, [
        number('yellow-8-1', 'yellow', 8), number('green-8-1', 'green', 8), number('green-8-0', 'green', 8),
      ]),
      run('meld-1-8', 0, 'blue', [9, 10, 11]),
      meld('meld-1-9', 'run', 1, [
        number('red-2-0', 'red', 2), number('blue-13-0', 'blue', 13), number('blue-1-1', 'blue', 1),
      ]),
      meld('meld-1-10', 'leg', 0, [
        number('green-9-0', 'green', 9), number('green-9-1', 'green', 9), number('red-9-1', 'red', 9),
      ]),
      run('meld-1-11', 1, 'yellow', [7, 8, 9]),
    ],
    phase: 'draw',
    currentPlayer: 1,
    roundStarter: 2,
    turnNumber: 15,
    mode: 'pairs',
  };
};
const exhaustiveBestMeld = (hand) => {
  let best = null;
  let bestValue = 0;
  const selected = [];
  const search = (start) => {
    if (selected.length >= 3) {
      const kind = getMeldKind(selected);
      const value = kind ? selected.length * 10 + (selected.length >= 7 ? 100 : 0) + 2 : 0;
      if (value > bestValue) {
        best = [...selected];
        bestValue = value;
      }
    }
    for (let index = start; index < hand.length; index += 1) {
      selected.push(hand[index]);
      search(index + 1);
      selected.pop();
    }
  };
  search(0);
  return best;
};

describe('búsqueda de juegos', () => {
  it('registra el agotamiento de presupuesto solo con los logs de depuración habilitados', () => {
    const originalInfo = console.info;
    const logged = [];
    const budget = () => ({
      remaining: 0,
      limit: 500,
      type: 'large-hand-meld-search',
      method: 'findBestMeld (test)',
      exhaustionReported: false,
    });

    try {
      console.info = (...args) => logged.push(args);
      setGameDebugEnabled(false);
      findBestMeld([], () => true, DEFAULT_AI_PREFERENCES, budget());
      assert.equal(logged.length, 0);

      setGameDebugEnabled(true);
      findBestMeld([], () => true, DEFAULT_AI_PREFERENCES, budget());
      assert.equal(logged.length, 1);
      assert.equal(logged[0][0], '[Burako] computer:budget-exhausted');
      assert.deepEqual(logged[0][1], {
        budgetType: 'large-hand-meld-search',
        method: 'findBestMeld (test)',
        limit: 500,
      });
    } finally {
      setGameDebugEnabled(false);
      console.info = originalInfo;
    }
  });
  it('conserva los resultados de la búsqueda exhaustiva con piernas, escaleras y comodines', () => {
    const hands = [
      [tile('unrelated-blue-1', 'blue', 1), tile('unrelated-green-9', 'green', 9), tile('unrelated-red-5', 'red', 5), tile('unrelated-yellow-11', 'yellow', 11)],
      [tile('leg-8-red', 'red', 8), tile('leg-8-blue', 'blue', 8), tile('leg-8-green', 'green', 8), tile('leg-4-yellow', 'yellow', 4)],
      [tile('run-4-green', 'green', 4), tile('run-6-green', 'green', 6), tile('run-wild-two-blue', 'blue', 2), tile('run-13-red', 'red', 13)],
      [tile('run-13-red-a', 'red', 13), tile('run-1-red', 'red', 1), tile('run-12-red', 'red', 12), tile('run-joker', null, 0, 'joker')],
      [tile('double-two-green-a', 'green', 2), tile('double-two-green-b', 'green', 2), tile('double-two-green-3', 'green', 3), tile('double-two-green-4', 'green', 4)],
    ];

    for (const hand of hands) {
      const expected = exhaustiveBestMeld(hand)?.map((item) => item.id) ?? null;
      const actual = findBestMeld(hand)?.map((item) => item.id) ?? null;
      assert.deepEqual(actual, expected);
    }
  });

  it('conserva combinaciones válidas al podar grupos incompatibles', () => {
    const hands = [
      [tile('prune-red-four', 'red', 4), tile('prune-blue-four', 'blue', 4), tile('prune-blue-five', 'blue', 5), tile('prune-green-five', 'green', 5)],
      [tile('prune-green-two', 'green', 2), tile('prune-green-three', 'green', 3), tile('prune-green-four', 'green', 4), tile('prune-red-two', 'red', 2)],
      [tile('prune-red-thirteen', 'red', 13), tile('prune-red-one-a', 'red', 1), tile('prune-red-one-b', 'red', 1), tile('prune-red-two-a', 'red', 2)],
      [tile('prune-leg-two-red', 'red', 2), tile('prune-leg-two-blue', 'blue', 2), tile('prune-leg-two-green', 'green', 2)],
      [tile('prune-red-eight', 'red', 8), tile('prune-blue-eight', 'blue', 8), tile('prune-joker', null, 0, 'joker')],
      [tile('prune-run-two', 'red', 2), tile('prune-run-three', 'red', 3), tile('prune-run-four', 'red', 4), tile('prune-run-joker', null, 0, 'joker')],
      [tile('prune-leg-eight-red', 'red', 8), tile('prune-leg-eight-blue', 'blue', 8), tile('prune-leg-eight-green', 'green', 8), tile('prune-leg-eight-wild-two', 'yellow', 2)],
    ];

    for (const hand of hands) {
      const expected = exhaustiveBestMeld(hand)?.map((item) => item.id) ?? null;
      const actual = findBestMeld(hand)?.map((item) => item.id) ?? null;
      assert.deepEqual(actual, expected);
    }
  });

  it('prefiere piernas cuando la personalidad así lo indica', () => {
    const hand = [
      tile('personality-run-five', 'red', 5),
      tile('personality-run-six', 'red', 6),
      tile('personality-run-seven', 'red', 7),
      tile('personality-leg-blue-five', 'blue', 5),
      tile('personality-leg-green-five', 'green', 5),
    ];
    const preferences = { ...DEFAULT_AI_PREFERENCES, preferredMeldKind: 'leg', meldKindPreferenceBonus: 4 };

    const best = findBestMeld(hand, () => true, preferences);

    assert.equal(getMeldKind(best), 'leg');
  });

  it('prefiere un juego puro cuando empata en tamaño y valor con uno que usa comodín', () => {
    const naturalRun = [
      tile('tie-break-blue-four', 'blue', 4),
      tile('tie-break-blue-three', 'blue', 3),
      tile('tie-break-blue-five', 'blue', 5),
      tile('tie-break-blue-two', 'blue', 2),
    ];
    const joker = tile('tie-break-joker', null, 0, 'joker');
    const best = findBestMeld(
      [...naturalRun.slice(0, 2), joker, naturalRun[2], naturalRun[3]],
      (tiles) => tiles.length === 4,
    );

    assert.ok(best);
    assert.equal(isPureMeld({ id: 'tie-break-result', kind: 'run', tiles: best, team: 0 }), true);
    assert.ok(naturalRun.every((item) => best.some((candidate) => candidate.id === item.id)));
  });
});

describe('descarte de la computadora', () => {
  it('elige una ficha poco útil y respeta la ficha excluida', () => {
    const one = tile('computer-discard-one', 'red', 1);
    const thirteen = tile('computer-discard-thirteen', 'blue', 13);
    const joker = tile('computer-discard-joker', null, 0, 'joker');
    const hand = [one, thirteen, joker];

    assert.equal(chooseDiscard(hand), thirteen);
    assert.equal(chooseDiscard(hand, one.id), thirteen);
    assert.throws(() => chooseDiscard([one], one.id), /No hay una ficha legal para descartar/);
  });

  it('ajusta el puntaje de las fichas según el riesgo de corte del oponente', () => {
    const one = tile('computer-risk-one', 'red', 1);
    const thirteen = tile('computer-risk-thirteen', 'blue', 13);
    const hand = [one, thirteen];
    const opponentCanasta = {
      id: 'computer-risk-opponent-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`computer-risk-opponent-eight-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 0,
    };

    assert.equal(chooseDiscard(hand).id, thirteen.id);
    assert.equal(chooseDiscard(hand, null, {
      opponentPlayers: [{ deadTaken: true, hand: Array.from({ length: 10 }, (_, index) => tile(`computer-risk-not-close-${index}`, 'green', index + 3)) }],
    }).id, one.id);
    assert.equal(chooseDiscard(hand, null, {
      opponentMelds: [opponentCanasta],
      opponentPlayers: [{ deadTaken: true, hand: [tile('computer-risk-near-cut-card', 'yellow', 10)] }],
    }).id, one.id);
    assert.equal(chooseDiscard(hand, null, {
      opponentMelds: [opponentCanasta],
      opponentPlayers: [
        { deadTaken: true, hand: Array.from({ length: 10 }, (_, index) => tile(`computer-risk-partner-hand-${index}`, 'green', index + 3)) },
        { deadTaken: false, hand: [tile('computer-risk-partner-near-cut', 'yellow', 10), tile('computer-risk-partner-last', 'yellow', 11)] },
      ],
    }).id, one.id);
  });

  it('conserva un #1 útil que puede seguir al #13 en una escalera', () => {
    const blueThirteen = tile('computer-discard-run-blue-thirteen', 'blue', 13);
    const blueOne = tile('computer-discard-run-blue-one', 'blue', 1);
    const greenThirteen = tile('computer-discard-run-green-thirteen', 'green', 13);
    const redFive = tile('computer-discard-run-red-five', 'red', 5);

    assert.equal(chooseDiscard([blueThirteen, blueOne, greenThirteen, redFive]).id, redFive.id);
  });

  it('prefiere descartar fichas naturales antes que comodines y descarta si solo tiene comodines', () => {
    const natural = tile('computer-discard-natural', 'red', 13);
    const specialJoker = tile('computer-discard-special-joker', null, 0, 'joker');
    const otherSpecialJoker = tile('computer-discard-other-special-joker', null, 0, 'joker');

    assert.equal(chooseDiscard([natural, specialJoker]).id, natural.id);
    assert.ok([specialJoker.id, otherSpecialJoker.id].includes(
      chooseDiscard([specialJoker, otherSpecialJoker]).id,
    ));
  });

  it('prefiere descartar un #2 antes que un comodín especial', () => {
    const two = tile('computer-discard-wild-two', 'red', 2);
    const specialJoker = tile('computer-discard-preferred-special-joker', null, 0, 'joker');

    assert.equal(chooseDiscard([two, specialJoker]).id, two.id);
  });

  it('evita descartar la ficha que completaría una canasta rival si tiene esa preferencia', () => {
    const eight = tile('opponent-canasta-eighth', 'red', 8);
    const five = tile('opponent-canasta-safe-five', 'green', 5);
    const meld = {
      id: 'opponent-six-eights',
      kind: 'leg',
      tiles: Array.from({ length: 6 }, (_, index) => tile(`opponent-six-eight-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 0,
    };
    const hand = [eight, five];
    const opponentPlayers = [{ deadTaken: true, hand: Array.from({ length: 10 }, (_, index) => tile(`opponent-not-near-cut-${index}`, 'green', index + 3)) }];

    assert.equal(chooseDiscard(hand, null, { opponentPlayers }).id, eight.id);
    assert.equal(chooseDiscard(hand, null, {
      opponentMelds: [meld],
      opponentPlayers,
      preferences: { ...DEFAULT_AI_PREFERENCES, avoidOpponentCanastaDiscards: true },
    }).id, five.id);
  });

  it('evita descartar la ficha que haría pura una canasta de cualquiera de los rivales', () => {
    const naturalThree = tile('opponent-purify-three', 'red', 3);
    const joker = tile('opponent-purify-joker', null, 0, 'joker');
    const meld = {
      id: 'opponent-impure-canasta',
      kind: 'run',
      tiles: [2, 4, 5, 6, 7, 8, 9].map((value) => tile(`opponent-impure-${value}`, 'red', value)),
      team: 1,
    };

    assert.equal(chooseDiscard([naturalThree, joker]).id, naturalThree.id);
    assert.equal(chooseDiscard([naturalThree, joker], null, {
      opponentMelds: [meld],
      preferences: { ...DEFAULT_AI_PREFERENCES, avoidOpponentCanastaDiscards: true },
    }).id, joker.id);
  });

  it('evita ayudar a juegos rivales a llegar a cinco o seis fichas', () => {
    const extension = tile('opponent-growth-eight', 'yellow', 8);
    const safeFive = tile('opponent-growth-safe-five-red', 'red', 5);
    const otherFive = tile('opponent-growth-safe-five-blue', 'blue', 5);
    const preferences = { ...DEFAULT_AI_PREFERENCES, avoidOpponentMeldExtensions: true };

    for (const existingLength of [4, 5]) {
      const meld = {
        id: `opponent-growth-${existingLength}-eights`,
        kind: 'leg',
        tiles: Array.from({ length: existingLength }, (_, index) =>
          tile(`opponent-growth-${existingLength}-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
        team: 0,
      };
      const hand = [extension, safeFive, otherFive];

      assert.equal(chooseDiscard(hand).id, extension.id);
      assert.notEqual(chooseDiscard(hand, null, { opponentMelds: [meld], preferences }).id, extension.id);
    }
  });

  it('evalúa extensiones que combinan el pozo con el descarte y las ignora si el rival ya tiene canasta', () => {
    const meld = {
      id: 'opponent-growth-three-eights',
      kind: 'leg',
      tiles: [0, 1, 2].map((index) => tile(`opponent-growth-three-${index}`, ['red', 'blue', 'green'][index], 8)),
      team: 0,
    };
    const extension = tile('opponent-growth-pile-eight', 'yellow', 8);
    const safeFive = tile('opponent-growth-pile-safe-five-red', 'red', 5);
    const otherFive = tile('opponent-growth-pile-safe-five-blue', 'blue', 5);
    const eightInPile = tile('opponent-growth-eight-in-pile', 'red', 8);
    const preferences = { ...DEFAULT_AI_PREFERENCES, avoidOpponentMeldExtensions: true };
    const hand = [extension, safeFive, otherFive];

    assert.equal(chooseDiscard(hand).id, extension.id);
    assert.notEqual(chooseDiscard(hand, null, {
      opponentMelds: [meld],
      discardPile: [eightInPile],
      preferences,
    }).id, extension.id);

    const canasta = {
      id: 'opponent-growth-already-has-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`opponent-growth-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 10)),
      team: 0,
    };

    assert.equal(chooseDiscard(hand, null, {
      opponentMelds: [meld, canasta],
      discardPile: [eightInPile],
      preferences,
    }).id, extension.id);
  });

  it('considera el pozo completo al evitar que un rival complete una canasta', () => {
    const meld = {
      id: 'opponent-run-one-to-five',
      kind: 'run',
      tiles: [1, 2, 3, 4, 5].map((value) => tile(`opponent-run-${value}`, 'green', value)),
      team: 0,
    };
    const six = tile('opponent-pile-run-six', 'green', 6);
    const safeFive = tile('opponent-pile-safe-five-red', 'red', 5);
    const otherFive = tile('opponent-pile-safe-five-blue', 'blue', 5);
    const sevenInPile = tile('opponent-pile-run-seven', 'green', 7);
    const preferences = { ...DEFAULT_AI_PREFERENCES, avoidOpponentCanastaDiscards: true };

    assert.equal(chooseDiscard([six, safeFive, otherFive]).id, six.id);
    const discard = chooseDiscard([six, safeFive, otherFive], null, {
      opponentMelds: [meld],
      discardPile: [sevenInPile],
      preferences,
    });

    assert.ok([safeFive.id, otherFive.id].includes(discard.id));
  });

  it('considera varias fichas del pozo para hacer pura una canasta rival', () => {
    const meld = {
      id: 'opponent-impure-run-with-two-gaps',
      kind: 'run',
      tiles: [2, 4, 5, 7, 8, 9, 10].map((value) => tile(`opponent-impure-run-${value}`, 'red', value)),
      team: 0,
    };
    const six = tile('opponent-pile-pure-run-six', 'red', 6);
    const safeTwelve = tile('opponent-pile-safe-twelve-blue', 'blue', 12);
    const otherSafeTwelve = tile('opponent-pile-safe-twelve-green', 'green', 12);
    const threeInPile = tile('opponent-pile-pure-run-three', 'red', 3);
    const preferences = { ...DEFAULT_AI_PREFERENCES, avoidOpponentCanastaDiscards: true };

    assert.equal(chooseDiscard([six, safeTwelve, otherSafeTwelve]).id, six.id);
    const discardAvoidingPure = chooseDiscard([six, safeTwelve, otherSafeTwelve], null, {
      opponentMelds: [meld],
      discardPile: [threeInPile],
      preferences,
    });

    assert.ok([safeTwelve.id, otherSafeTwelve.id].includes(discardAvoidingPure.id));
  });
});

describe('turnos de la computadora', () => {
  it('permite a la IA de la pareja agregar a un juego del equipo sin ver la mano de su compañero', () => {
    const initial = createGameWithRandomStarter(2000, () => 0.5, [0, 0], 1, 2, undefined, 'pairs');
    const added = tile('partner-ai-run-three', 'red', 3);
    const leftover = tile('partner-ai-leftover', 'blue', 12);
    const meld = {
      id: 'partner-ai-run',
      kind: 'run',
      tiles: [4, 5, 6].map((value) => tile(`partner-ai-run-${value}`, 'red', value)),
      team: 0,
    };
    const players = [...initial.players];
    players[0] = { ...players[0], hand: [tile('hidden-partner-card', 'yellow', 10)] };
    players[2] = { ...players[2], hand: [added, leftover, tile('partner-ai-spare', 'green', 1)] };
    const state = {
      ...initial,
      players,
      melds: [meld],
      deadPiles: [[], []],
      phase: 'play',
      currentPlayer: 2,
    };

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0.5, 2);

    assert.equal(steps[0].melds[0].tiles.length, 4);
    assert.equal(steps[0].players[0].hand[0].id, 'hidden-partner-card');
    assert.equal(steps.at(-1).currentPlayer, 3);
  });

  it('limita el análisis del pozo a la ventana configurada', () => {
    const hand = [
      tile('window-green-five', 'green', 5),
      tile('window-green-eight', 'green', 8),
      tile('window-blue-one', 'blue', 1),
      tile('window-red-eleven', 'red', 11),
      tile('window-yellow-four', 'yellow', 4),
    ];
    const discard = [tile('window-green-six', 'green', 6), tile('window-joker', null, 0, 'joker')];
    const state = computerState({ hand, discard, stock: [tile('window-stock', 'blue', 10)] });
    const preferences = { ...DEFAULT_AI_PREFERENCES, discardPileWindow: 1 };

    const steps = runComputerTurnSteps(state, preferences, () => 0.5);

    assert.equal(steps[0].discard.length, 2);
    assert.equal(steps[0].players[1].hand.length, 6);
  });

  it('evita levantar el pozo ante un rival cerca de cortar si no completa canasta', () => {
    const opponentCanasta = {
      id: 'near-cut-opponent-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`near-cut-opponent-eight-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 0,
    };
    const hand = [
      tile('near-cut-ai-run-four', 'red', 4),
      tile('near-cut-ai-run-six', 'red', 6),
      tile('near-cut-ai-unmatched-one', 'blue', 1),
      tile('near-cut-ai-unmatched-ten', 'yellow', 10),
    ];
    const discard = [tile('near-cut-ai-run-five-in-pile', 'red', 5)];
    const stock = [tile('near-cut-ai-stock', 'green', 12)];
    const state = computerState({
      hand,
      melds: [opponentCanasta],
      discard,
      stock,
      opponentHand: [tile('near-cut-opponent-one', 'green', 4), tile('near-cut-opponent-two', 'yellow', 9)],
      opponentDeadTaken: true,
    });

    const avoidsPile = runComputerTurnSteps(state);

    assert.equal(avoidsPile[0].discard.length, 1);
    assert.equal(avoidsPile[0].players[1].hand.length, hand.length + 1);
    assert.equal(avoidsPile[0].stock.length, 0);
  });

  it('evita levantar el pozo ante un rival cerca de cortar si no tiene canasta', () => {
    const opponentCanasta = {
      id: 'near-cut-opponent-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`near-cut-opponent-eight-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 0,
    };
    const ownCanasta = {
      id: 'near-cut-ai-existing-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`near-cut-ai-eight-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 1,
    };
    const hand = [
      tile('near-cut-ai-run-four', 'red', 4),
      tile('near-cut-ai-run-six', 'red', 6),
      tile('near-cut-ai-unmatched-one', 'blue', 1),
      tile('near-cut-ai-unmatched-ten', 'yellow', 10),
    ];
    const discard = [tile('near-cut-ai-run-five-in-pile', 'red', 5)];
    const stock = [tile('near-cut-ai-stock', 'green', 12)];
    const state = computerState({
      hand,
      melds: [opponentCanasta, ownCanasta],
      discard,
      stock,
      opponentHand: [tile('near-cut-opponent-one', 'green', 4), tile('near-cut-opponent-two', 'yellow', 9)],
      opponentDeadTaken: true,
    });
    const allowsPile = runComputerTurnSteps(state);

    assert.equal(allowsPile[0].discard.length, 0);
    assert.equal(allowsPile[0].players[1].hand.length, hand.length + discard.length);
  });

  it('permite levantar el pozo si permite formar una canasta pese al rival cerca de cortar', () => {
    const opponentCanasta = {
      id: 'near-cut-canasta-forming-opponent-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`near-cut-canasta-forming-opponent-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 0,
    };
    const hand = ['red', 'blue', 'green', 'yellow'].map((color, index) =>
      tile(`near-cut-canasta-forming-hand-${index}`, color, 9));
    const discard = ['red', 'blue', 'green'].map((color, index) =>
      tile(`near-cut-canasta-forming-pile-${index}`, color, 9));
    const state = computerState({
      hand,
      melds: [opponentCanasta],
      discard,
      stock: [tile('near-cut-canasta-forming-stock', 'yellow', 12)],
      opponentHand: [tile('near-cut-canasta-forming-opponent-one', 'green', 4)],
      opponentDeadTaken: true,
    });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].discard.length, 0);
    assert.equal(steps[0].players[1].hand.length, hand.length + discard.length);
  });

  it('permite levantar el pozo si completa una canasta extendiendo un juego propio con fichas de la mano', () => {
    const opponentCanasta = {
      id: 'near-cut-extending-opponent-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`near-cut-extending-opponent-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 0,
    };
    const ownRun = {
      id: 'near-cut-extending-own-run',
      kind: 'run',
      tiles: [3, 4, 5, 6, 7].map((value) => tile(`near-cut-extending-own-${value}`, 'red', value)),
      team: 1,
    };
    const hand = [
      tile('near-cut-extending-hand-eight', 'red', 8),
      tile('near-cut-extending-hand-blue-four', 'blue', 4),
      tile('near-cut-extending-hand-blue-five', 'blue', 5),
      tile('near-cut-extending-hand-green-one', 'green', 1),
    ];
    const discard = [
      tile('near-cut-extending-pile-nine', 'red', 9),
      tile('near-cut-extending-pile-blue-six', 'blue', 6),
    ];
    const state = computerState({
      hand,
      melds: [opponentCanasta, ownRun],
      discard,
      stock: [tile('near-cut-extending-stock', 'yellow', 12)],
      opponentHand: [tile('near-cut-extending-opponent-one', 'green', 4)],
      opponentDeadTaken: true,
    });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].discard.length, 0);
    assert.equal(steps[0].players[1].hand.length, hand.length + discard.length);
  });

  it('puede retener combinaciones formadas según la probabilidad del perfil', () => {
    const hand = [
      tile('retain-run-three', 'red', 3),
      tile('retain-run-four', 'red', 4),
      tile('retain-run-five', 'red', 5),
      tile('retain-unmatched-blue-twelve', 'blue', 12),
      tile('retain-unmatched-yellow-ten', 'yellow', 10),
    ];
    const initial = computerState({ hand, phase: 'play' });
    const preferences = { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 0 };
    const probabilisticPreferences = { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 0.5 };

    const steps = runComputerTurnSteps(initial, preferences, () => 0.5);
    const laysWithProbability = runComputerTurnSteps(initial, probabilisticPreferences, () => 0.25);
    const retainsWithProbability = runComputerTurnSteps(initial, probabilisticPreferences, () => 0.75);

    assert.equal(steps.some((step) => step.melds.length > 0), false);
    assert.equal(steps.at(-1).currentPlayer, 0);
    assert.ok(laysWithProbability.some((step) => step.melds.length > 0));
    assert.equal(retainsWithProbability.some((step) => step.melds.length > 0), false);
  });

  it('usa la probabilidad de bajar juegos específica para parejas', () => {
    const hand = [
      tile('pair-lay-run-three', 'red', 3),
      tile('pair-lay-run-four', 'red', 4),
      tile('pair-lay-run-five', 'red', 5),
      tile('pair-lay-unmatched-blue-twelve', 'blue', 12),
      tile('pair-lay-unmatched-yellow-ten', 'yellow', 10),
    ];
    const preferences = {
      ...DEFAULT_AI_PREFERENCES,
      layMeldProbability: 0,
      layMeldProbabilityForPairs: 1,
    };
    const individualSteps = runComputerTurnSteps(computerState({ hand, phase: 'play' }), preferences, () => 0.5);
    const pairSteps = runComputerTurnSteps(computerState({ hand, phase: 'play', mode: 'pairs' }), preferences, () => 0.5);

    assert.equal(individualSteps.some((step) => step.melds.length > 0), false);
    assert.ok(pairSteps.some((step) => step.melds.length > 0));
  });

  it('retiene una escalera larga al bajar otro juego si el perfil manipula en partidas individuales', () => {
    const longRun = Array.from({ length: 6 }, (_, index) => tile(`manipulate-green-${index + 5}`, 'green', index + 5));
    const otherRun = [5, 6, 7].map((value) => tile(`manipulate-red-${value}`, 'red', value));
    const hand = [...longRun, ...otherRun];
    const preferences = {
      ...DEFAULT_AI_PREFERENCES,
      layMeldProbability: 1,
      manipulateOpponentOnSinglePlay: true,
    };

    const steps = runComputerTurnSteps(computerState({ hand, phase: 'play' }), preferences);
    const laidMelds = steps.flatMap((step) => step.melds);

    assert.ok(laidMelds.some((meld) => meld.tiles.some((item) => item.id === otherRun[0].id)));
    assert.equal(laidMelds.some((meld) => meld.tiles.some((item) => item.id === longRun[0].id)), false);
  });

  it('también puede retener una escalera larga y bajar una pierna alternativa', () => {
    const longRun = [4, 5, 6, 7, 8].map((value) => tile(`manipulate-yellow-${value}`, 'yellow', value));
    const otherLeg = ['red', 'blue', 'green'].map((color) => tile(`manipulate-${color}-nine`, color, 9));
    const hand = [...longRun, ...otherLeg];
    const preferences = {
      ...DEFAULT_AI_PREFERENCES,
      layMeldProbability: 1,
      manipulateOpponentOnSinglePlay: true,
    };

    const steps = runComputerTurnSteps(computerState({ hand, phase: 'play' }), preferences);
    const laidMelds = steps.flatMap((step) => step.melds);

    assert.ok(laidMelds.some((meld) => meld.kind === 'leg' && meld.tiles.some((item) => item.id === otherLeg[0].id)));
    assert.equal(laidMelds.some((meld) => meld.tiles.some((item) => item.id === longRun[0].id)), false);
  });

  it('retiene una pierna larga al bajar otra pierna y una escalera', () => {
    const longLeg = [
      ...['red', 'blue', 'green', 'yellow'].map((color) => tile(`manipulate-long-leg-${color}`, color, 13)),
      tile('manipulate-long-leg-joker', null, 0, 'joker'),
    ];
    const otherLeg = ['red', 'blue', 'yellow'].map((color) => tile(`manipulate-short-leg-${color}`, color, 4));
    const otherRun = [5, 6, 7].map((value) => tile(`manipulate-short-run-${value}`, 'green', value));
    const preferences = {
      ...DEFAULT_AI_PREFERENCES,
      layMeldProbability: 1,
      manipulateOpponentOnSinglePlay: true,
    };

    const steps = runComputerTurnSteps(
      computerState({ hand: [...longLeg, ...otherLeg, ...otherRun], phase: 'play' }),
      preferences,
    );
    const laidMelds = steps.at(-1).melds;

    assert.equal(laidMelds.length, 2);
    assert.ok(laidMelds.some((meld) => meld.kind === 'leg' && meld.tiles.some((item) => item.id === otherLeg[0].id)));
    assert.ok(laidMelds.some((meld) => meld.kind === 'run' && meld.tiles.some((item) => item.id === otherRun[0].id)));
    assert.equal(laidMelds.some((meld) => meld.tiles.some((item) => item.id === longLeg[0].id)), false);
  });

  it('no retiene juegos largos si el perfil no lo permite o juega en parejas', () => {
    const longRun = Array.from({ length: 6 }, (_, index) => tile(`no-manipulate-green-${index + 5}`, 'green', index + 5));
    const otherRun = [5, 6, 7].map((value) => tile(`no-manipulate-red-${value}`, 'red', value));
    const hand = [...longRun, ...otherRun];
    const preferences = { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 1 };
    const withoutPreference = runComputerTurnSteps(computerState({ hand, phase: 'play' }), preferences);
    const inPairs = runComputerTurnSteps(
      computerState({ hand, phase: 'play', mode: 'pairs' }),
      { ...preferences, manipulateOpponentOnSinglePlay: true },
    );

    for (const steps of [withoutPreference, inPairs]) {
      const firstMeld = steps.find((step) => step.melds.length > 0)?.melds[0];
      assert.ok(firstMeld?.tiles.some((item) => item.id === longRun[0].id));
    }
  });

  it('puede ignorar probabilísticamente el valor de extender sus juegos al evaluar el pozo', () => {
    const meld = {
      id: 'own-five-eights',
      kind: 'leg',
      tiles: Array.from({ length: 5 }, (_, index) => tile(`own-five-eight-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 1,
    };
    const hand = [
      tile('pozo-evaluation-blue-one', 'blue', 1),
      tile('pozo-evaluation-green-four', 'green', 4),
      tile('pozo-evaluation-yellow-nine', 'yellow', 9),
      tile('pozo-evaluation-red-twelve', 'red', 12),
    ];
    const discard = [tile('pozo-evaluation-red-eight', 'red', 8)];
    const state = computerState({ hand, melds: [meld], discard, stock: [tile('pozo-evaluation-stock', 'blue', 6)] });

    const evaluatesMelds = (probability, random) => runComputerTurnSteps(state, {
      ...DEFAULT_AI_PREFERENCES,
      ownMeldDiscardPileEvaluationProbability: probability,
    }, random);
    const skipsMelds = evaluatesMelds(0, () => 0.5);
    const considersMelds = evaluatesMelds(1, () => 0.5);
    const considersByChance = evaluatesMelds(0.5, () => 0.25);
    const skipsByChance = evaluatesMelds(0.5, () => 0.75);

    assert.equal(skipsMelds[0].discard.length, 1);
    assert.equal(considersMelds[0].discard.length, 0);
    assert.equal(considersByChance[0].discard.length, 0);
    assert.equal(skipsByChance[0].discard.length, 1);
  });

  it('levanta un pozo largo que permite formar canasta pura y varios juegos grandes desde la mano', () => {
    const hand = [
      tile('scenario-yellow-11-a', 'yellow', 11),
      tile('scenario-joker', null, 0, 'joker'),
      tile('scenario-red-5', 'red', 5),
      tile('scenario-red-7', 'red', 7),
      tile('scenario-yellow-13', 'yellow', 13),
      tile('scenario-yellow-9-a', 'yellow', 9),
      tile('scenario-yellow-7', 'yellow', 7),
      tile('scenario-yellow-12', 'yellow', 12),
      tile('scenario-yellow-11-b', 'yellow', 11),
      tile('scenario-yellow-8', 'yellow', 8),
      tile('scenario-yellow-9-b', 'yellow', 9),
    ];
    const discard = [
      tile('scenario-yellow-10', 'yellow', 10),
      tile('scenario-green-5', 'green', 5),
      tile('scenario-yellow-3', 'yellow', 3),
      tile('scenario-red-3', 'red', 3),
      tile('scenario-blue-12', 'blue', 12),
      tile('scenario-green-11', 'green', 11),
      tile('scenario-blue-7-a', 'blue', 7),
      tile('scenario-green-8', 'green', 8),
      tile('scenario-green-6', 'green', 6),
      tile('scenario-blue-7-b', 'blue', 7),
      tile('scenario-green-13', 'green', 13),
      tile('scenario-red-13', 'red', 13),
      tile('scenario-green-9', 'green', 9),
      tile('scenario-green-7', 'green', 7),
      tile('scenario-green-4', 'green', 4),
      tile('scenario-red-8', 'red', 8),
      tile('scenario-red-6', 'red', 6),
      tile('scenario-yellow-4', 'yellow', 4),
      tile('scenario-green-2', 'green', 2),
    ];
    const opponentMelds = [
      {
        id: 'scenario-opponent-run',
        kind: 'run',
        team: 0,
        tiles: [
          tile('scenario-opponent-red-6', 'red', 6),
          tile('scenario-opponent-wild', 'yellow', 2),
          tile('scenario-opponent-red-8', 'red', 8),
          tile('scenario-opponent-red-9', 'red', 9),
        ],
      },
      {
        id: 'scenario-opponent-ones',
        kind: 'leg',
        team: 0,
        tiles: [
          tile('scenario-opponent-yellow-1', 'yellow', 1),
          tile('scenario-opponent-blue-1-a', 'blue', 1),
          tile('scenario-opponent-blue-1-b', 'blue', 1),
        ],
      },
    ];
    const dead = Array.from({ length: 11 }, (_, index) =>
      tile(`scenario-dead-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], (index % 13) + 1));
    const initial = computerState({
      hand,
      melds: opponentMelds,
      discard,
      stock: [tile('scenario-stock', 'red', 4)],
      deadPiles: [[], dead],
      opponentHand: Array.from({ length: 6 }, (_, index) =>
        tile(`scenario-opponent-hand-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], index + 2)),
    });
    const state = {
      ...initial,
      players: initial.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };
    const multivac = AI_PROFILES.find(({ id }) => id === 'multivac');

    const steps = runComputerTurnSteps(state, multivac.preferences, () => 0.99);

    assert.equal(discard.length, 19);
    assert.equal(steps[0].discard.length, 0);
    assert.ok(steps.some((step) => step.melds.some((meld) =>
      meld.team === 1
      && meld.tiles.length >= 7
      && meld.tiles.every((item) => item.kind === 'number' && item.value !== 2))));
    const yellowCanasta = steps.at(-1).melds.find((meld) =>
      meld.team === 1
      && meld.kind === 'run'
      && meld.tiles.length >= 7
      && meld.tiles.every((item) => item.color === 'yellow'));
    assert.ok(yellowCanasta);
    assert.equal(yellowCanasta.tiles.some((item) => item.kind === 'joker' || item.value === 2), false);
    const greenMeld = steps.at(-1).melds.find((meld) =>
      meld.team === 1
      && meld.kind === 'run'
      && meld.tiles.some((item) => item.color === 'green'));
    assert.deepEqual(greenMeld?.tiles.map((item) => item.value).sort((a, b) => a - b), [5, 6, 7, 8]);
    assert.ok(steps.at(-1).players[1].hand.length < hand.length + discard.length);
  });

  it('levanta una ficha natural que pura una canasta potencial y conserva el comodín en la mano', () => {
    const joker = tile('pure-potential-joker', null, 0, 'joker');
    const hand = [
      tile('pure-potential-yellow-7', 'yellow', 7),
      tile('pure-potential-yellow-8', 'yellow', 8),
      tile('pure-potential-yellow-9', 'yellow', 9),
      joker,
      tile('pure-potential-yellow-11', 'yellow', 11),
      tile('pure-potential-yellow-12', 'yellow', 12),
      tile('pure-potential-yellow-13', 'yellow', 13),
      tile('pure-potential-red-4', 'red', 4),
      tile('pure-potential-blue-12', 'blue', 12),
    ];
    const discard = [
      tile('pure-potential-yellow-10', 'yellow', 10),
      tile('pure-potential-red-1', 'red', 1),
      tile('pure-potential-blue-6', 'blue', 6),
      tile('pure-potential-green-13', 'green', 13),
      tile('pure-potential-red-9', 'red', 9),
    ];
    const initial = computerState({
      hand,
      discard,
      stock: [tile('pure-potential-stock', 'green', 6)],
    });
    const state = {
      ...initial,
      players: initial.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };
    const multivac = AI_PROFILES.find(({ id }) => id === 'multivac');

    const steps = runComputerTurnSteps(state, multivac.preferences, () => 0.99);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(steps[0].players[1].hand.some((item) => item.id === joker.id));
  });

  it('baja un juego natural cuando el atril crece demasiado', () => {
    const hand = [
      ...[4, 5, 6, 7, 8].map((value) => tile(`large-hand-green-${value}`, 'green', value)),
      ...Array.from({ length: 14 }, (_, index) =>
        tile(`large-hand-unrelated-${index}`, ['red', 'blue', 'yellow'][index % 3], (index % 13) + 1)),
    ];
    const state = computerState({
      hand,
      stock: [tile('large-hand-stock', 'red', 10)],
      deadTaken: true,
    });

    const steps = runComputerTurnSteps(state, { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 0 });

    assert.ok(steps.some((step) => step.melds.some((meld) =>
      meld.tiles.length >= 3
      && meld.tiles.every((item) => item.kind === 'number' && item.color === 'green'))));
    assert.ok(steps.some((step) => step.melds.some((meld) =>
      meld.kind === 'run' && meld.tiles.length === 3
      && meld.tiles.some((item) => item.value === 5)
      && meld.tiles.some((item) => item.value === 7))));
    assert.ok(steps.at(-1).players[1].hand.length < hand.length);
  });

  it('suma combinaciones disjuntas al evaluar la utilidad de un pozo largo', () => {
    const hand = [
      tile('composite-red-5', 'red', 5),
      tile('composite-red-7', 'red', 7),
      tile('composite-yellow-3', 'yellow', 3),
      tile('composite-yellow-9', 'yellow', 9),
      tile('composite-blue-3', 'blue', 3),
    ];
    const discard = [
      tile('composite-green-4', 'green', 4),
      tile('composite-green-5', 'green', 5),
      tile('composite-green-6', 'green', 6),
      tile('composite-green-7', 'green', 7),
      tile('composite-green-8', 'green', 8),
      tile('composite-green-9', 'green', 9),
      tile('composite-red-6', 'red', 6),
      tile('composite-red-8', 'red', 8),
      tile('composite-yellow-4', 'yellow', 4),
      tile('composite-yellow-5', 'yellow', 5),
      tile('composite-yellow-6', 'yellow', 6),
      tile('composite-red-1', 'red', 1),
      tile('composite-blue-2', 'blue', 2),
      tile('composite-yellow-11', 'yellow', 11),
      tile('composite-blue-10', 'blue', 10),
      tile('composite-red-13', 'red', 13),
      tile('composite-blue-1', 'blue', 1),
      tile('composite-green-12', 'green', 12),
      tile('composite-red-10', 'red', 10),
      tile('composite-blue-13', 'blue', 13),
    ];
    const initial = computerState({
      hand,
      discard,
      stock: [tile('composite-stock', 'green', 3)],
    });
    const state = {
      ...initial,
      players: initial.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };
    const multivac = AI_PROFILES.find(({ id }) => id === 'multivac');

    const steps = runComputerTurnSteps(state, multivac.preferences, () => 0.99);

    assert.equal(discard.length, 20);
    assert.equal(steps[0].discard.length, 0);
    assert.equal(steps[0].players[1].hand.length, hand.length + discard.length);
  });

  it('valora la primera canasta y las canastas adicionales según el objetivo de partida', () => {
    const existingCanasta = {
      id: 'pile-evaluation-existing-canasta',
      kind: 'leg',
      team: 1,
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`pile-evaluation-existing-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 13)),
    };
    const hand = [
      tile('pile-evaluation-hand-red-eight', 'red', 8),
      tile('pile-evaluation-hand-blue-eight', 'blue', 8),
      tile('pile-evaluation-hand-green-eight', 'green', 8),
      tile('pile-evaluation-hand-yellow-eight', 'yellow', 8),
      tile('pile-evaluation-hand-red-one', 'red', 1),
      tile('pile-evaluation-hand-blue-four', 'blue', 4),
      tile('pile-evaluation-hand-green-ten', 'green', 10),
      tile('pile-evaluation-hand-yellow-thirteen', 'yellow', 13),
    ];
    const discard = [
      tile('pile-evaluation-discard-red-eight', 'red', 8),
      tile('pile-evaluation-discard-blue-eight', 'blue', 8),
      tile('pile-evaluation-discard-green-eight', 'green', 8),
      tile('pile-evaluation-discard-red-three', 'red', 3),
      tile('pile-evaluation-discard-blue-six', 'blue', 6),
      tile('pile-evaluation-discard-green-twelve', 'green', 12),
      tile('pile-evaluation-discard-yellow-one', 'yellow', 1),
      tile('pile-evaluation-discard-red-five', 'red', 5),
    ];
    const decide = (target, hasCanasta) => {
      const state = computerState({
        hand,
        melds: hasCanasta ? [existingCanasta] : [],
        discard,
        stock: [tile(`pile-evaluation-stock-${target}-${hasCanasta}`, 'yellow', 9)],
        target,
      });
      return runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0);
    };

    const pointsWithoutCanasta = decide(2000, false);
    const pointsWithCanasta = decide(2000, true);
    const cutWithoutCanasta = decide('cut', false);
    const cutWithCanasta = decide('cut', true);

    assert.equal(pointsWithoutCanasta[0].discard.length, 0);
    assert.equal(pointsWithCanasta[0].discard.length, 0);
    assert.equal(cutWithoutCanasta[0].discard.length, 0);
    assert.equal(cutWithCanasta[0].discard.length, discard.length);
  });

  it('penaliza en partidas por corte las fichas del pozo que no puede aprovechar', () => {
    const existingCanasta = {
      id: 'cut-pile-unused-existing-canasta',
      kind: 'leg',
      team: 1,
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`cut-pile-unused-existing-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 13)),
    };
    const hand = [tile('cut-pile-unused-hand-seven', 'red', 7)];
    const discard = [
      tile('cut-pile-unused-blue-seven', 'blue', 7),
      tile('cut-pile-unused-green-seven', 'green', 7),
      ...['red', 'blue', 'green'].map((color) => tile(`cut-pile-unused-${color}-four`, color, 4)),
      ...['red', 'blue', 'green'].map((color) => tile(`cut-pile-unused-${color}-ten`, color, 10)),
      tile('cut-pile-unused-yellow-one', 'yellow', 1),
      tile('cut-pile-unused-yellow-twelve', 'yellow', 12),
    ];
    const decide = (target) => runComputerTurnSteps(computerState({
      hand,
      melds: [existingCanasta],
      discard,
      stock: [tile(`cut-pile-unused-stock-${target}`, 'yellow', 9)],
      deadPiles: [[], []],
      target,
    }), DEFAULT_AI_PREFERENCES, () => 0);

    const points = decide(2000);
    const cut = decide('cut');

    assert.equal(points[0].discard.length, 0);
    assert.equal(cut[0].discard.length, discard.length);
  });

  it('roba del montón si una ficha del pozo completaría juego pero no reúne cinco fichas', () => {
    const hand = [tile('computer-green-9', 'green', 9), tile('computer-green-7', 'green', 7), tile('computer-red-7', 'red', 7)];
    const topDiscard = tile('computer-green-8-discard', 'green', 8);
    const stockTile = tile('computer-stock-tile', 'blue', 5);
    const state = computerState({ hand, stock: [stockTile], discard: [topDiscard], deadTaken: true });

    const next = runComputerTurn(state);

    assert.equal(next.phase, 'draw');
    assert.equal(next.currentPlayer, 0);
    assert.deepEqual(next.stock, []);
    assert.equal(next.players[1].hand.length, 3);
    assert.ok(next.discard.some((item) => item.id === topDiscard.id));
  });

  it('levanta un pozo largo que permite formar una primera canasta', () => {
    const hand = [
      tile('computer-run-five', 'green', 5),
      tile('computer-run-eight', 'green', 8),
      tile('computer-unrelated-one', 'blue', 1),
      tile('computer-unrelated-eleven', 'red', 11),
      tile('computer-unrelated-four', 'yellow', 4),
    ];
    const discard = [
      ...Array.from({ length: 17 }, (_, index) => tile(`computer-top-twenty-old-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], (index % 13) + 1)),
      tile('computer-run-six-discard', 'green', 6),
      tile('computer-run-eight-discard-one', 'red', 8),
      tile('computer-run-eight-discard-two', 'blue', 8),
    ];
    const state = computerState({ hand, discard, stock: [tile('computer-ten-stock', 'red', 10)] });

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(steps.some((step) => step.melds.some((meld) =>
      meld.team === 1 && isCanasta(meld))));
  });

  it('roba del montón si un pozo largo agrega más fichas de las que justifica el juego', () => {
    const hand = [
      tile('computer-run-five', 'green', 5),
      tile('computer-run-eight', 'green', 8),
      tile('computer-unrelated-one', 'blue', 1),
      tile('computer-unrelated-eleven', 'red', 11),
      tile('computer-unrelated-four', 'yellow', 4),
    ];
    const discard = [
      ...Array.from({ length: 17 }, (_, index) => tile(
        `computer-top-twenty-old-${index}`,
        index === 2 ? 'red' : ['red', 'blue', 'green', 'yellow'][index % 4],
        (index % 13) + 1,
      )),
      tile('computer-run-six-discard', 'green', 6),
      tile('computer-run-eight-discard-one', 'red', 8),
      tile('computer-run-eight-discard-two', 'blue', 8),
    ];
    const state = computerState({ hand, discard, stock: [tile('computer-ten-stock', 'red', 10)] });

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0);

    assert.equal(steps[0].discard.length, discard.length);
    assert.equal(steps[0].players[1].hand.length, hand.length + 1);
    assert.equal(steps[0].stock.length, 0);
  });

  it('roba del montón si el pozo gasta un #2 que mejora juegos disponibles en la mano', () => {
    const hand = [
      tile('npc-blue-two', 'blue', 2),
      tile('npc-blue-five', 'blue', 5),
      tile('npc-yellow-thirteen', 'yellow', 13),
      tile('npc-blue-three-a', 'blue', 3),
      tile('npc-blue-one', 'blue', 1),
      tile('npc-green-one', 'green', 1),
      tile('npc-blue-three-b', 'blue', 3),
      tile('npc-blue-six', 'blue', 6),
      tile('npc-green-eight', 'green', 8),
      tile('npc-blue-eight', 'blue', 8),
      tile('npc-green-five', 'green', 5),
    ];
    const yellowTwelve = tile('npc-discard-yellow-twelve', 'yellow', 12);
    const state = computerState({
      hand,
      discard: [tile('npc-discard-red-thirteen', 'red', 13), yellowTwelve],
      stock: [tile('npc-stock', 'green', 3)],
    });
    const npcProfile = AI_PROFILES.find(({ id }) => id === 'npc');
    state.players[1] = { ...state.players[1], aiProfileId: 'npc' };

    const steps = runComputerTurnSteps(state, npcProfile.preferences, () => 0.25);

    assert.equal(getMeldKind([yellowTwelve, hand[2], hand[0]]), 'run');
    assert.equal(getMeldKind([hand[3], hand[0], hand[1], hand[7]]), 'run');
    assert.equal(steps[0].discard.length, 2);
    assert.equal(steps[0].players[1].hand.length, hand.length + 1);
    assert.equal(steps[0].stock.length, 0);
  });

  it('levanta y juega el pozo cuando amplía claramente una pierna natural', () => {
    const hand = [
      tile('computer-lift-eight-red', 'red', 8),
      tile('computer-lift-eight-blue', 'blue', 8),
      tile('computer-lift-eight-green', 'green', 8),
      tile('computer-lift-one-blue', 'blue', 1),
      tile('computer-lift-four-yellow', 'yellow', 4),
    ];
    const fourthEight = tile('computer-lift-eight-yellow', 'yellow', 8);
    const state = computerState({
      hand,
      discard: [fourthEight],
      stock: [tile('computer-lift-stock', 'green', 10)],
    });
    const npcProfile = AI_PROFILES.find(({ id }) => id === 'npc');
    state.players[1] = { ...state.players[1], aiProfileId: 'npc' };

    const steps = runComputerTurnSteps(
      state,
      { ...npcProfile.preferences, layMeldProbability: 0 },
      () => 0.99,
    );
    const playedMeld = steps.flatMap((step) => step.melds).find((meld) =>
      meld.tiles.some((item) => item.id === fourthEight.id));

    assert.equal(steps[0].discard.length, 0);
    assert.deepEqual(playedMeld?.tiles.map((item) => item.id).sort(), [
      'computer-lift-eight-blue',
      'computer-lift-eight-green',
      'computer-lift-eight-red',
      'computer-lift-eight-yellow',
    ]);
  });

  it('valora y conserva el comodín especial que gana al levantar el pozo', () => {
    const five = tile('computer-wild-run-five', 'green', 5);
    const six = tile('computer-wild-run-six', 'green', 6);
    const joker = tile('computer-wild-run-joker', null, 0, 'joker');
    const unrelated = [tile('computer-wild-unrelated-red-twelve', 'red', 12), tile('computer-wild-unrelated-yellow-thirteen', 'yellow', 13)];
    const state = computerState({
      hand: [five, unrelated[0]],
      discard: [six, joker, unrelated[1]],
      stock: [tile('computer-wild-stock', 'blue', 4)],
    });

    const steps = runComputerTurnSteps(
      state,
      { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 0 },
      () => 0.99,
    );
    const meld = steps.flatMap((step) => step.melds).find((candidate) => candidate.tiles.some((item) => item.id === joker.id));

    assert.equal(steps[0].discard.length, 0);
    assert.equal(steps[0].stock.length, 1);
    assert.equal(meld, undefined);
    assert.equal(steps[0].players[1].hand.length, 5);
    assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === joker.id));
    assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === six.id));
  });

  it('no levanta el pozo si el comodín no puede hacer compatibles las fichas', () => {
    const state = computerState({
      hand: [tile('computer-incompatible-red-eight', 'red', 8), tile('computer-incompatible-blue-nine', 'blue', 9)],
      discard: [
        tile('computer-incompatible-green-seven', 'green', 7),
        tile('computer-incompatible-joker', null, 0, 'joker'),
        tile('computer-incompatible-yellow-twelve', 'yellow', 12),
      ],
      stock: [tile('computer-incompatible-stock', 'blue', 4)],
    });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].discard.length, 3);
    assert.equal(steps[0].stock.length, 0);
    assert.ok(steps.every((step) => step.melds.length === 0));
  });

  it('roba del montón si un juego pequeño no compensa levantar diez fichas', () => {
    const hand = [tile('computer-top-ten-hand-1', 'blue', 4), tile('computer-top-ten-hand-2', 'red', 9)];
    const discard = [
      tile('computer-top-ten-old-1', 'red', 1),
      tile('computer-top-ten-old-2', 'blue', 7),
      tile('computer-top-ten-old-3', 'green', 11),
      tile('computer-top-ten-old-4', 'yellow', 3),
      tile('computer-top-ten-old-5', 'red', 6),
      tile('computer-top-ten-old-6', 'blue', 10),
      tile('computer-top-ten-old-7', 'green', 12),
      tile('computer-top-ten-match-1', 'yellow', 8),
      tile('computer-top-ten-match-2', 'red', 8),
      tile('computer-top-ten-match-3', 'blue', 8),
    ];
    const state = computerState({ hand, discard, stock: [tile('computer-top-ten-stock', 'green', 5)] });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].discard.length, discard.length);
    assert.equal(steps[0].players[1].hand.length, hand.length + 1);
    assert.equal(steps[0].stock.length, 0);
  });

  it('no evalúa pozos de más de veinte fichas', () => {
    const hand = [tile('computer-outside-hand-1', 'red', 8), tile('computer-outside-hand-2', 'blue', 12)];
    const discard = [
      tile('computer-outside-match-1', 'yellow', 8),
      tile('computer-outside-match-2', 'green', 8),
      tile('computer-outside-match-3', 'blue', 8),
      tile('computer-outside-1', 'red', 1),
      tile('computer-outside-2', 'red', 5),
      tile('computer-outside-3', 'red', 9),
      tile('computer-outside-4', 'blue', 2),
      tile('computer-outside-5', 'blue', 6),
      tile('computer-outside-6', 'blue', 10),
      tile('computer-outside-7', 'green', 3),
      tile('computer-outside-8', 'green', 7),
      ...Array.from({ length: 10 }, (_, index) => tile(`computer-outside-extra-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], (index % 13) + 1)),
    ];
    const state = computerState({ hand, discard, stock: [tile('computer-outside-stock', 'yellow', 11)] });

    const steps = runComputerTurnSteps(state);

    assert.notEqual(steps[0].discard.length, 0);
    assert.equal(steps[0].stock.length, 0);
  });

  it('levanta el pozo cuando una ficha completa una canasta de un juego propio', () => {
    const meld = {
      id: 'computer-near-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 6 }, (_, index) => tile(`computer-near-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 1,
    };
    const hand = [tile('computer-canasta-hand-1', 'red', 1), tile('computer-canasta-hand-2', 'blue', 4), tile('computer-canasta-hand-3', 'green', 9), tile('computer-canasta-hand-4', 'yellow', 12)];
    const state = computerState({ hand, melds: [meld], discard: [tile('computer-canasta-discard', 'red', 8)], stock: [tile('computer-canasta-stock', 'blue', 10)] });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].discard.length, 0);
    assert.equal(steps[1].melds[0].tiles.length, 7);
  });

  it('levanta el pozo con montón agotado si permite completar una canasta con fichas retenidas', () => {
    const greenRun = {
      id: 'multivac-empty-stock-green-run',
      kind: 'run',
      tiles: [5, 6, 7, 8].map((value) => tile(`multivac-empty-stock-green-${value}`, 'green', value)),
      team: 1,
    };
    const greenFour = tile('multivac-empty-stock-green-four', 'green', 4);
    const greenNine = tile('multivac-empty-stock-green-nine', 'green', 9);
    const joker = tile('multivac-empty-stock-joker', null, 0, 'joker');
    const multivacProfile = AI_PROFILES.find((profile) => profile.id === 'multivac');
    const state = computerState({
      hand: [
        joker,
        tile('multivac-empty-stock-yellow-three', 'yellow', 3),
        tile('multivac-empty-stock-red-three', 'red', 3),
        tile('multivac-empty-stock-blue-seven-a', 'blue', 7),
        tile('multivac-empty-stock-blue-seven-b', 'blue', 7),
        greenNine,
        greenFour,
        tile('multivac-empty-stock-yellow-four', 'yellow', 4),
        tile('multivac-empty-stock-green-two', 'green', 2),
        tile('multivac-empty-stock-red-one', 'red', 1),
      ],
      melds: [greenRun],
      discard: [
        tile('multivac-empty-stock-discard-blue-twelve', 'blue', 12),
        tile('multivac-empty-stock-discard-red-thirteen', 'red', 13),
        tile('multivac-empty-stock-discard-yellow-nine', 'yellow', 9),
        tile('multivac-empty-stock-discard-yellow-twelve', 'yellow', 12),
      ],
    });
    const multivacState = {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };

    const steps = runComputerTurnSteps(multivacState, multivacProfile.preferences, () => 0.99);
    const next = steps.at(-1);
    const completedRun = next.melds.find((meld) => meld.id === greenRun.id);
    const newMeld = next.melds.find((meld) =>
      meld.id !== greenRun.id
      && meld.tiles.some((meldTile) => meldTile.id === 'multivac-empty-stock-green-two'));

    assert.equal(steps[0].discard.length, 0);
    assert.equal(isCanasta(completedRun), true);
    assert.ok([greenFour, greenNine, joker].every((played) =>
      completedRun.tiles.some((meldTile) => meldTile.id === played.id)));
    assert.ok(newMeld);
    assert.equal(completedRun.tiles.some((meldTile) => meldTile.id === 'multivac-empty-stock-green-two'), false);
  });

  it('levanta un pozo rentable para bajar un juego aunque no complete otra canasta', () => {
    const existingCanasta = {
      id: 'multivac-empty-profitable-existing-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`multivac-empty-profitable-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 13)),
      team: 1,
    };
    const state = computerState({
      hand: [
        tile('multivac-empty-profitable-red-seven', 'red', 7),
        tile('multivac-empty-profitable-blue-seven', 'blue', 7),
        tile('multivac-empty-profitable-green-seven', 'green', 7),
        tile('multivac-empty-profitable-yellow-four', 'yellow', 4),
        tile('multivac-empty-profitable-red-one', 'red', 1),
      ],
      melds: [existingCanasta],
      discard: [tile('multivac-empty-profitable-discard-green-thirteen', 'green', 13)],
    });
    const multivacState = {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };

    const steps = runComputerTurnSteps(
      multivacState,
      AI_PROFILES.find((profile) => profile.id === 'multivac').preferences,
    );
    const newLeg = steps.flatMap((step) => step.melds).find((meld) =>
      meld.id !== existingCanasta.id
      && ['multivac-empty-profitable-red-seven', 'multivac-empty-profitable-blue-seven', 'multivac-empty-profitable-green-seven']
        .every((id) => meld.tiles.some((meldTile) => meldTile.id === id)));

    assert.equal(steps[0].discard.length, 0);
    assert.ok(newLeg);
  });

  it('no levanta un pozo que parece rentable, si aun no tiene canasta', () => {
    const state = computerState({
      hand: [
        tile('multivac-empty-profitable-red-seven', 'red', 7),
        tile('multivac-empty-profitable-blue-seven', 'blue', 7),
        tile('multivac-empty-profitable-green-seven', 'green', 7),
        tile('multivac-empty-profitable-yellow-four', 'yellow', 4),
        tile('multivac-empty-profitable-red-one', 'red', 1),
      ],
      melds: [],
      discard: [tile('multivac-empty-profitable-discard-green-thirteen', 'green', 13)],
    });
    const multivacState = {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };

    const steps = runComputerTurnSteps(
      multivacState,
      AI_PROFILES.find((profile) => profile.id === 'multivac').preferences,
    );
    
    assert.equal(steps[0].phase, 'round-over');
    assert.equal(steps[0].discard.length, 1);
  });

  it('no levanta un pozo cuyos puntos sin usar superan lo que suma el juego habilitado', () => {
    const existingCanasta = {
      id: 'multivac-empty-unprofitable-existing-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`multivac-empty-unprofitable-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 13)),
      team: 1,
    };
    const state = computerState({
      hand: [
        tile('multivac-empty-unprofitable-red-seven', 'red', 7),
        tile('multivac-empty-unprofitable-blue-seven', 'blue', 7),
        tile('multivac-empty-unprofitable-green-seven', 'green', 7),
        tile('multivac-empty-unprofitable-yellow-four', 'yellow', 4),
        tile('multivac-empty-unprofitable-red-one', 'red', 1),
      ],
      melds: [existingCanasta],
      discard: [
        tile('multivac-empty-unprofitable-discard-red-thirteen', 'red', 13),
        tile('multivac-empty-unprofitable-discard-blue-twelve', 'blue', 12),
        tile('multivac-empty-unprofitable-discard-yellow-eleven', 'yellow', 11),
        tile('multivac-empty-unprofitable-discard-green-ten', 'green', 10),
      ],
    });
    const multivacState = {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac' }
        : player),
    };

    const steps = runComputerTurnSteps(
      multivacState,
      AI_PROFILES.find((profile) => profile.id === 'multivac').preferences,
    );

    assert.equal(steps.length, 1);
    assert.equal(steps[0].phase, 'round-over');
    assert.equal(steps[0].discard.length, 4);
  });

  it('completa una canasta propia antes de bajar aparte el juego formado con el pozo', () => {
    const threeLeg = {
      id: 'multivac-existing-three-leg',
      kind: 'leg',
      tiles: [
        tile('multivac-existing-three-wild', 'blue', 2),
        tile('multivac-existing-three-green', 'green', 3),
        tile('multivac-existing-three-red', 'red', 3),
      ],
      team: 1,
    };
    const multivacProfile = AI_PROFILES.find((profile) => profile.id === 'multivac');
    const state = computerState({
      hand: [
        tile('multivac-hand-blue-three', 'blue', 3),
        tile('multivac-hand-red-ten', 'red', 10),
        tile('multivac-hand-blue-four-a', 'blue', 4),
        tile('multivac-hand-green-twelve-a', 'green', 12),
        tile('multivac-hand-green-twelve-b', 'green', 12),
        tile('multivac-hand-green-ten', 'green', 10),
        tile('multivac-hand-yellow-nine', 'yellow', 9),
        tile('multivac-hand-red-five', 'red', 5),
        tile('multivac-hand-blue-four-b', 'blue', 4),
        tile('multivac-hand-red-three', 'red', 3),
        tile('multivac-hand-yellow-three', 'yellow', 3),
      ],
      melds: [threeLeg],
      discard: [
        tile('multivac-pozo-green-three', 'green', 3),
        tile('multivac-pozo-blue-three', 'blue', 3),
      ],
      stock: [tile('multivac-stock', 'blue', 5)],
    });
    const multivacState = {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? { ...player, aiProfileId: 'multivac', deadTaken: true }
        : player),
    };

    const next = runComputerTurn(multivacState, multivacProfile.preferences, () => 0.99);

    const completedThreeLeg = next.melds.find((meld) => meld.id === threeLeg.id);
    assert.equal(isCanasta(completedThreeLeg), true);
    assert.equal(next.melds.filter((meld) => meld.team === 1 && meld.kind === 'leg' && meld.tiles.some((item) => item.value === 3)).length, 1);
    assert.equal(next.melds.some((meld) => meld.id !== threeLeg.id && meld.kind === 'leg'
      && meld.tiles.some((item) => item.id === 'multivac-hand-blue-three')), false);
  });

  it('arma canasta con el pozo, aprovecha comodines para armar una impura, juego extra y extender existentes para poder cortar', () => {
    const greenThree = tile('green-3-1', 'green', 3);
    const greenTwelve = tile('green-12-0', 'green', 12);
    const yellowTwelve = tile('yellow-12-1', 'yellow', 12);
    const yellowTen = tile('yellow-10-0', 'yellow', 10);
    const yellowThree = tile('yellow-3-1', 'yellow', 3);
    const greenNine = tile('green-9-1', 'green', 9);
    const blueNine = tile('blue-9-0', 'blue', 9);
    const twoGreen = tile('green-2-0', 'green', 2);
    const twoRed = tile('red-2-1', 'red', 2);
    const twoBlue = tile('blue-2-1', 'blue', 2);

    const leg4 = {
      id: 'meld-3-0',
      kind: 'leg',
      tiles: [4, 4, 4, 4, 4].map((value, index) =>
        tile(`leg4-${index}`, ['red', 'yellow', 'yellow', 'green', 'green'][index], value)),
      team: 1,
    };
    const leg11 = {
      id: 'meld-3-1',
      kind: 'leg',
      tiles: [tile('yellow-11-1', 'yellow', 11), tile('green-11-0', 'green', 11), tile('yellow-11-0', 'yellow', 11), tile('red-11-1', 'red', 11), tile('green-11-1', 'green', 11), tile('blue-11-1', 'blue', 11)],
      team: 1,
    };
    const leg8 = {
      id: 'meld-3-2',
      kind: 'leg',
      tiles: ['green', 'blue', 'red', 'blue', 'yellow'].map((color, index) =>
        tile(`leg8-${index}`, color, 8)),
      team: 1,
    };
    const leg5 = {
      id: 'meld-3-3',
      kind: 'leg',
      tiles: ['blue', 'green', 'yellow', 'yellow', 'red'].map((color, index) =>
        tile(`leg5-${index}`, color, 5)),
      team: 1,
    };
    const leg3 = {
      id: 'meld-3-6',
      kind: 'leg',
      tiles: ['blue', 'blue', 'green', 'red', 'yellow', 'red'].map((color, index) =>
        tile(`leg3-${index}`, color, 3)),
      team: 1,
    };
    const leg12 = {
      id: 'meld-3-7',
      kind: 'leg',
      tiles: ['yellow', 'blue', 'red', 'blue'].map((color, index) =>
        tile(`leg12-${index}`, color, 12)),
      team: 1,
    };
    const state = computerState({
      hand: [twoGreen, twoRed, twoBlue, greenNine, blueNine],
      melds: [leg4, leg11, leg8, leg5, leg3, leg12],
      stock: [greenThree, greenTwelve],
      discard: [yellowTwelve, yellowTen, yellowThree],
      deadTaken: true,
    });

    const next = runComputerTurn(state, DEFAULT_AI_PREFERENCES, () => 0.99);

    assert.equal(next.phase, 'round-over');
    assert.equal(next.players[1].hand.length, 0);
    assert.equal(next.discard.at(-1).id, yellowTen.id);
    assert.equal(isCanasta(next.melds.find((meld) => meld.id === leg11.id)), true);
    assert.ok(next.melds.some((meld) =>
      meld.kind === 'leg'
      && meld.tiles.some((item) => item.id === greenNine.id)
      && meld.tiles.some((item) => item.id === blueNine.id)));
  });

  it('Bender completa primer canasta al sumar fichas del pozo y un comodín', () => {
    const twelveLeg = {
      id: 'bender-first-canasta-twelve-leg',
      kind: 'leg',
      tiles: ['red', 'green', 'blue', 'blue'].map((color, index) =>
        tile(`bender-first-canasta-twelve-existing-${index}`, color, 12)),
      team: 1,
    };
    const joker = tile('joker-bender-first-canasta', null, 0, 'joker');
    const two = tile('bender-first-canasta-two', 'green', 2);
    const yellowTwelve = tile('yellow-12-1', 'yellow', 12);
    const redTwelve = tile('red-12-1', 'red', 12);
    const state = computerState({
      hand: [joker, two],
      melds: [twelveLeg],
      stock: [tile('bender-first-canasta-stock-blue', 'blue', 10), tile('bender-first-canasta-stock-green', 'green', 9)],
      discard: [tile('bender-first-canasta-discard-four', 'green', 4), tile('bender-first-canasta-discard-nine', 'red', 9), yellowTwelve, tile('bender-first-canasta-discard-three', 'yellow', 3), redTwelve],
      deadTaken: true,
      opponentHand: [tile('bender-first-canasta-opponent-yellow-twelve', 'yellow', 12)],
      opponentDeadTaken: true,
    });
    const benderProfile = AI_PROFILES.find((profile) => profile.id === 'bender');
    const benderState = {
      ...state,
      players: state.players.map((player) =>
        player.id === 1 ? { ...player, aiProfileId: 'bender' } : player),
    };

    const next = runComputerTurn(benderState, benderProfile.preferences, () => 0.99);

    const completedTwelveLeg = next.melds.find((meld) => meld.id === twelveLeg.id);
    assert.equal(isCanasta(completedTwelveLeg), true);
    assert.ok(completedTwelveLeg.tiles.some((item) => item.id === yellowTwelve.id));
    assert.ok(completedTwelveLeg.tiles.some((item) => item.id === redTwelve.id));
    assert.ok(completedTwelveLeg.tiles.some((item) => item.id === joker.id));
  });

  it('Bender completa segunda canasta al sumar fichas del pozo y un comodín', () => {
    const twelveLeg = {
      id: 'bender-twelve-leg',
      kind: 'leg',
      tiles: ['red', 'green', 'blue', 'blue'].map((color, index) =>
        tile(`bender-twelve-existing-${index}`, color, 12)),
      team: 1,
    };
    const existingCanasta = {
      id: 'bender-existing-canasta',
      kind: 'leg',
      tiles: ['red', 'green', 'yellow', 'blue', 'red', 'green', 'yellow'].map((color, index) =>
        tile(`bender-existing-canasta-${index}`, color, 13)),
      team: 1,
    };
    const joker = tile('joker-bender', null, 0, 'joker');
    const two = tile('bender-two', 'green', 2);
    const yellowTwelve = tile('yellow-12-1', 'yellow', 12);
    const redTwelve = tile('red-12-1', 'red', 12);
    const state = computerState({
      hand: [joker, two],
      melds: [twelveLeg, existingCanasta],
      stock: [tile('bender-stock-blue', 'blue', 10), tile('bender-stock-green', 'green', 9)],
      discard: [tile('bender-discard-four', 'green', 4), tile('bender-discard-nine', 'red', 9), yellowTwelve, tile('bender-discard-three', 'yellow', 3), redTwelve],
      deadTaken: true,
      opponentHand: [tile('bender-opponent-yellow-twelve', 'yellow', 12)],
      opponentDeadTaken: true,
    });
    const benderProfile = AI_PROFILES.find((profile) => profile.id === 'bender');
    const benderState = {
      ...state,
      players: state.players.map((player) =>
        player.id === 1 ? { ...player, aiProfileId: 'bender' } : player),
    };

    const next = runComputerTurn(benderState, benderProfile.preferences, () => 0.99);

    const completedTwelveLeg = next.melds.find((meld) => meld.id === twelveLeg.id);
    assert.equal(isCanasta(completedTwelveLeg), true);
    assert.ok(completedTwelveLeg.tiles.some((item) => item.id === yellowTwelve.id));
    assert.ok(completedTwelveLeg.tiles.some((item) => item.id === redTwelve.id));
    assert.ok(completedTwelveLeg.tiles.some((item) => item.id === joker.id));
  });

  it('levanta el pozo cuando una ficha lleva un juego de cinco a seis', () => {
    const meld = {
      id: 'computer-six-tile-meld',
      kind: 'leg',
      tiles: Array.from({ length: 5 }, (_, index) => tile(`computer-six-tile-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 9)),
      team: 1,
    };
    const hand = [tile('computer-six-hand-1', 'red', 1), tile('computer-six-hand-2', 'blue', 4), tile('computer-six-hand-3', 'green', 8), tile('computer-six-hand-4', 'yellow', 12)];
    const state = computerState({ hand, melds: [meld], discard: [tile('computer-six-discard', 'red', 9)], stock: [tile('computer-six-stock', 'blue', 10)] });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].discard.length, 0);
    assert.equal(steps[1].melds[0].tiles.length, 6);
  });

  it('levanta el pozo y prefiere extender una pierna existente antes de bajar las mismas fichas como juego nuevo', () => {
    const existingTenLeg = {
      id: 'computer-existing-ten-leg',
      kind: 'leg',
      tiles: ['green', 'red', 'blue'].map((color, index) =>
        tile(`computer-existing-ten-${index}`, color, 10)),
      team: 1,
    };
    const yellowTenA = tile('computer-yellow-ten-a', 'yellow', 10);
    const yellowTenB = tile('computer-yellow-ten-b', 'yellow', 10);
    const redTen = tile('computer-red-ten-from-discard', 'red', 10);
    const state = computerState({
      hand: [yellowTenA, yellowTenB, tile('computer-blue-six', 'blue', 6), tile('computer-red-six', 'red', 6)],
      melds: [existingTenLeg],
      stock: [tile('computer-stock-yellow-five', 'yellow', 5), tile('computer-stock-yellow-nine', 'yellow', 9)],
      discard: [tile('computer-discard-yellow-one', 'yellow', 1), tile('computer-discard-yellow-thirteen', 'yellow', 13), redTen],
      mode: 'pairs',
    });
    const halProfile = AI_PROFILES.find((profile) => profile.id === 'hal-9000');
    const halState = {
      ...state,
      players: state.players.map((player) =>
        player.id === 1 ? { ...player, aiProfileId: 'hal-9000' } : player),
    };

    const next = runComputerTurn(halState, halProfile.preferences, () => 0.99);
    const tenLegs = next.melds.filter((meld) =>
      meld.kind === 'leg' && meld.tiles.every((item) => item.value === 10));

    assert.equal(tenLegs.length, 1);
    assert.equal(tenLegs[0].id, existingTenLeg.id);
    assert.equal(tenLegs[0].tiles.length, 6);
  });

  it('levanta el pozo y purifica una canasta de escalera antes de bajar una escalera nueva', () => {
    const impureRun = {
      id: 'computer-pile-purify-existing-run',
      kind: 'run',
      tiles: [
        tile('computer-pile-purify-two', 'red', 2),
        ...[4, 5, 6, 7, 8, 9].map((value) =>
          tile(`computer-pile-purify-existing-${value}`, 'red', value)),
      ],
      team: 1,
    };
    const three = tile('computer-pile-purify-three', 'red', 3);
    const hand = [
      tile('computer-pile-purify-one', 'red', 1),
      tile('computer-pile-purify-second-two', 'red', 2),
      tile('computer-pile-purify-blue-six', 'blue', 6),
      tile('computer-pile-purify-yellow-eight', 'yellow', 8),
    ];
    const state = computerState({
      hand,
      melds: [impureRun],
      discard: [three],
      stock: [tile('computer-pile-purify-stock', 'green', 5)],
    });

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0.99);
    const extendedRun = steps[1]?.melds.find((meld) => meld.id === impureRun.id);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(extendedRun);
    assert.ok(extendedRun.tiles.some((item) => item.id === three.id));
    assert.equal(extendedRun.tiles.length, 8);
    assert.equal(isPureMeld(extendedRun), true);
    assert.equal(steps[1].melds.some((meld) =>
      meld.id !== impureRun.id && meld.kind === 'run'
      && meld.tiles.some((item) => item.id === hand[0].id)), false);
  });

  it('levanta el pozo y baja una escalera nueva en vez de extender una canasta que no puede purificar', () => {
    const joker = tile('computer-pile-no-purify-joker', null, 0, 'joker');
    const impureRun = {
      id: 'computer-pile-no-purify-existing-run',
      kind: 'run',
      tiles: [
        tile('computer-pile-no-purify-two', 'red', 2),
        joker,
        ...[4, 5, 6, 7, 8].map((value) =>
          tile(`computer-pile-no-purify-existing-${value}`, 'red', value)),
      ],
      team: 1,
    };
    const nine = tile('computer-pile-no-purify-nine', 'red', 9);
    const ten = tile('computer-pile-no-purify-ten', 'red', 10);
    const eleven = tile('computer-pile-no-purify-eleven', 'red', 11);
    const state = computerState({
      hand: [
        ten,
        eleven,
        tile('computer-pile-no-purify-blue-six', 'blue', 6),
        tile('computer-pile-no-purify-yellow-eight', 'yellow', 8),
      ],
      melds: [impureRun],
      discard: [nine],
      stock: [tile('computer-pile-no-purify-stock', 'green', 5)],
    });

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0.99);
    const newRun = steps[1]?.melds.find((meld) =>
      meld.id !== impureRun.id && meld.kind === 'run' && meld.tiles.some((item) => item.id === nine.id));
    const unchangedImpureRun = steps[1]?.melds.find((meld) => meld.id === impureRun.id);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(newRun);
    assert.ok(newRun.tiles.some((item) => item.id === ten.id));
    assert.ok(newRun.tiles.some((item) => item.id === eleven.id));
    assert.equal(unchangedImpureRun.tiles.length, 7);
    assert.equal(unchangedImpureRun.tiles.some((item) => item.id === nine.id), false);
    assert.equal(isPureMeld(unchangedImpureRun), false);
  });

  it('extiende una escalera que no es canasta si el pozo permite completarla antes que bajar otra', () => {
    const existingRun = {
      id: 'computer-pile-non-canasta-to-canasta-run',
      kind: 'run',
      tiles: [4, 5, 6, 7, 8].map((value) =>
        tile(`computer-pile-non-canasta-existing-${value}`, 'red', value)),
      team: 1,
    };
    const nine = tile('computer-pile-non-canasta-nine', 'red', 9);
    const ten = tile('computer-pile-non-canasta-ten', 'red', 10);
    const eleven = tile('computer-pile-non-canasta-eleven', 'red', 11);
    const state = computerState({
      hand: [
        ten,
        eleven,
        tile('computer-pile-non-canasta-blue-six', 'blue', 6),
        tile('computer-pile-non-canasta-yellow-eight', 'yellow', 8),
      ],
      melds: [existingRun],
      discard: [nine],
      stock: [tile('computer-pile-non-canasta-stock', 'green', 5)],
    });

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0.99);
    const extendedRun = steps[1]?.melds.find((meld) => meld.id === existingRun.id);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(extendedRun);
    assert.ok(extendedRun.tiles.some((item) => item.id === nine.id));
    assert.ok(extendedRun.tiles.some((item) => item.id === ten.id));
    assert.equal(extendedRun.tiles.length, 7);
    assert.equal(isCanasta(extendedRun), true);
    assert.equal(steps[1].melds.some((meld) =>
      meld.id !== existingRun.id && meld.kind === 'run'
      && meld.tiles.some((item) => item.id === eleven.id)), false);
  });

  it('baja la escalera nueva si extender la escalera no canasta aprovecha menos fichas', () => {
    const existingRun = {
      id: 'computer-pile-choose-new-run',
      kind: 'run',
      tiles: [3, 4, 5, 6].map((value) =>
        tile(`computer-pile-choose-new-existing-${value}`, 'red', value)),
      team: 1,
    };
    const five = tile('computer-pile-choose-new-second-five', 'red', 5);
    const six = tile('computer-pile-choose-new-second-six', 'red', 6);
    const seven = tile('computer-pile-choose-new-seven', 'red', 7);
    const eight = tile('computer-pile-choose-new-eight', 'red', 8);
    const state = computerState({
      hand: [
        five,
        six,
        tile('computer-pile-choose-new-blue-six', 'blue', 6),
        tile('computer-pile-choose-new-yellow-eight', 'yellow', 8),
      ],
      melds: [existingRun],
      discard: [seven, eight],
      stock: [tile('computer-pile-choose-new-stock', 'green', 5)],
    });

    const steps = runComputerTurnSteps(state, DEFAULT_AI_PREFERENCES, () => 0.99);
    const newRun = steps[1]?.melds.find((meld) =>
      meld.id !== existingRun.id && meld.kind === 'run' && meld.tiles.some((item) => item.id === seven.id));
    const unchangedRun = steps[1]?.melds.find((meld) => meld.id === existingRun.id);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(newRun);
    assert.ok(newRun.tiles.some((item) => item.id === five.id));
    assert.ok(newRun.tiles.some((item) => item.id === six.id));
    assert.ok(newRun.tiles.some((item) => item.id === eight.id));
    assert.equal(newRun.tiles.length, 4);
    assert.equal(unchangedRun.tiles.length, 4);
    assert.equal(unchangedRun.tiles.some((item) => item.id === seven.id), false);
    assert.equal(unchangedRun.tiles.some((item) => item.id === eight.id), false);
  });

  it('rechaza agregar fichas que dejarían una ficha sin canasta y completa el turno', () => {
    const existing = [tile('meld-eight-red', 'red', 8), tile('meld-eight-blue', 'blue', 8), tile('meld-eight-green', 'green', 8)];
    const meld = { id: 'computer-leg-eight', kind: 'leg', tiles: existing, team: 1 };
    const hand = [tile('computer-eight-yellow', 'yellow', 8), tile('computer-eight-red-copy', 'red', 8)];
    const state = computerState({ hand, melds: [meld], deadTaken: true, phase: 'play' });

    const steps = runComputerTurnSteps(state);
    const next = runComputerTurn(state);

    assert.ok(steps.length > 0);
    assert.deepEqual(next, steps[steps.length - 1]);
    assert.equal(next.phase, 'draw');
    assert.equal(next.currentPlayer, 0);
    assert.equal(next.melds[0].tiles.length, 3);
    assert.equal(next.players[1].hand.length, 1);
  });

  it('elige una combinación menor en vez de bajar una que dejaría una ficha sin canasta', () => {
    const hand = [
      tile('computer-eight-red-0', 'red', 8),
      tile('computer-eight-blue-0', 'blue', 8),
      tile('computer-eight-green-0', 'green', 8),
      tile('computer-eight-yellow-0', 'yellow', 8),
      tile('computer-eight-red-1', 'red', 8),
    ];
    const state = computerState({ hand, deadTaken: true, phase: 'play' });

    const next = runComputerTurn(state, { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 1 });

    assert.equal(next.phase, 'draw');
    assert.equal(next.currentPlayer, 0);
    assert.equal(next.melds.length, 1);
    assert.equal(next.melds[0].tiles.length, 3);
    assert.equal(next.players[1].hand.length, 1);
  });

  it('no descarta la única ficha restringida después de levantar un pozo de una ficha', () => {
    const restricted = tile('computer-restricted-discard', 'green', 3);
    const hand = [restricted, tile('computer-discard-four', 'blue', 4), tile('computer-discard-nine', 'red', 9)];
    const state = computerState({ hand, phase: 'play', restrictedDiscardTileId: restricted.id });

    const next = runComputerTurn(state);

    assert.equal(next.phase, 'draw');
    assert.equal(next.currentPlayer, 0);
    assert.equal(next.discard[0].id === restricted.id, false);
    assert.ok(next.players[1].hand.some((item) => item.id === restricted.id));
  });

  it('prefiere formar otro juego o extender un juego chico antes que agrandar una canasta', () => {
    const canasta = {
      id: 'computer-prefer-new-run',
      kind: 'run',
      tiles: [1, 2, 3, 4, 5, 6, 7].map((value) => tile(`computer-prefer-new-${value}`, 'red', value)),
      team: 1,
    };
    const newRunTiles = [8, 9, 10].map((value) => tile(`computer-prefer-new-hand-${value}`, 'red', value));
    const newRunState = computerState({
      hand: [...newRunTiles, tile('computer-prefer-new-unmatched', 'blue', 12)],
      melds: [canasta],
      phase: 'play',
    });

    const newRunResult = runComputerTurn(newRunState, { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 1 });
    assert.equal(newRunResult.melds[0].tiles.length, 7);
    assert.ok(newRunResult.melds.some((meld) =>
      newRunTiles.every((runTile) => meld.tiles.some((item) => item.id === runTile.id))));

    const smallRun = {
      id: 'computer-prefer-small-run',
      kind: 'run',
      tiles: [9, 10, 11, 12, 13].map((value) => tile(`computer-prefer-small-${value}`, 'red', value)),
      team: 1,
    };
    const eight = tile('computer-prefer-small-eight', 'red', 8);
    const smallRunResult = runComputerTurn(computerState({
      hand: [eight, tile('computer-prefer-small-unmatched-blue', 'blue', 4), tile('computer-prefer-small-unmatched-green', 'green', 12)],
      melds: [canasta, smallRun],
      phase: 'play',
    }));

    assert.equal(smallRunResult.melds.find((meld) => meld.id === canasta.id).tiles.length, 7);
    assert.equal(smallRunResult.melds.find((meld) => meld.id === smallRun.id).tiles.length, 6);
    assert.ok(smallRunResult.melds.find((meld) => meld.id === smallRun.id).tiles.some((item) => item.id === eight.id));
  });

  it('tras robar del pozo, Data reserva las fichas necesarias para completar escalera en canasta pura', () => {
    const state = dataYellowCanastaScenario();
    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const steps = runComputerTurnSteps(state, dataProfile.preferences, () => 0.99);
    const next = steps.at(-1);
    const yellowRun = next.melds.find((meld) => meld.id === 'meld-1-11');
    const sixLeg = next.melds.find((meld) => meld.id === 'meld-1-3');

    assert.equal(steps[0].players[1].hand.at(-1).id, 'yellow-5-0');
    assert.equal(yellowRun.tiles.length, 7);
    assert.equal(isPureMeld(yellowRun), true);
    assert.deepEqual(
      yellowRun.tiles.map((item) => item.value).sort((a, b) => a - b),
      [3, 4, 5, 6, 7, 8, 9],
    );
    assert.equal(sixLeg.tiles.some((item) => item.id === 'yellow-6-1'), false);
  });

  it('tras levantar el pozo en parejas, extiende en bloque una escalera con comodín intermedio', () => {
    const wildTwo = tile('data-pairs-run-red-two', 'red', 2);
    const yellowFive = tile('data-pairs-run-yellow-five', 'yellow', 5);
    const yellowSix = tile('data-pairs-run-yellow-six', 'yellow', 6);
    const yellowSeven = tile('data-pairs-run-yellow-seven', 'yellow', 7);
    const yellowNine = tile('data-pairs-run-yellow-nine', 'yellow', 9);
    const yellowFour = tile('data-pairs-run-yellow-four', 'yellow', 4);
    const yellowRun = {
      id: 'data-pairs-run-with-wild',
      kind: 'run',
      tiles: [wildTwo, yellowFive, yellowSix],
      team: 1,
    };
    const initial = computerState({
      hand: [
        yellowNine,
        tile('data-pairs-run-green-one', 'green', 1),
        tile('data-pairs-run-yellow-one', 'yellow', 1),
      ],
      melds: [yellowRun],
      stock: [tile('data-pairs-run-stock', 'blue', 8)],
      discard: [yellowSeven, yellowFour],
      mode: 'pairs',
    });
    const state = {
      ...initial,
      players: initial.players.map((player) => player.id === 1
        ? { ...player, name: 'Data', aiProfileId: 'data' }
        : player),
    };
    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const steps = runComputerTurnSteps(state, dataProfile.preferences, () => 0);
    const next = steps.at(-1);
    const extendedRun = next.melds.find((meld) => meld.id === yellowRun.id);

    assert.equal(steps[0].phase, 'play');
    assert.equal(steps[0].players[1].hand.some((item) => item.id === yellowFour.id), true);
    assert.ok(extendedRun.tiles.some((item) => item.id === yellowFour.id));
    assert.ok(extendedRun.tiles.some((item) => item.id === yellowSeven.id));
    assert.ok(extendedRun.tiles.some((item) => item.id === yellowNine.id));
    assert.equal(extendedRun.tiles.length, 6);
  });

  it('tras robar del pozo, Data acerca la escalera a canasta aunque aún no pueda completarla', () => {
    const sixLeg = {
      id: 'canasta-plan-fallback-six-leg',
      kind: 'leg',
      tiles: ['blue', 'green', 'red'].map((color) => tile(`canasta-plan-six-${color}`, color, 6)),
      team: 1,
    };
    const yellowRun = {
      id: 'canasta-plan-fallback-yellow-run',
      kind: 'run',
      tiles: [7, 8, 9].map((value) => tile(`canasta-plan-yellow-${value}`, 'yellow', value)),
      team: 1,
    };
    const six = tile('canasta-plan-fallback-yellow-six', 'yellow', 6);
    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const next = runComputerTurn(computerState({
      hand: [
        six,
        tile('canasta-plan-fallback-yellow-four', 'yellow', 4),
        tile('canasta-plan-fallback-unmatched-blue', 'blue', 1),
        tile('canasta-plan-fallback-unmatched-green', 'green', 12),
      ],
      melds: [sixLeg, yellowRun],
      stock: [tile('canasta-plan-fallback-yellow-five', 'yellow', 5)],
      phase: 'draw',
      mode: 'pairs',
    }), dataProfile.preferences, () => 0.99);

    const extendedRun = next.melds.find((meld) => meld.id === yellowRun.id);
    assert.deepEqual(
      extendedRun.tiles.map((item) => item.value).sort((a, b) => a - b),
      [4, 5, 6, 7, 8, 9],
    );
    assert.equal(next.melds.find((meld) => meld.id === sixLeg.id).tiles.some((item) => item.id === six.id), false);
    assert.equal(next.players[1].hand.length, 1);
  });

  it('extiende la escalera si esa jugada permite cerrar descartando la última ficha', () => {
    const canasta = {
      id: 'canasta-plan-closing-existing-canasta',
      kind: 'run',
      tiles: [1, 2, 3, 4, 5, 6, 7].map((value) =>
        tile(`canasta-plan-closing-canasta-${value}`, 'red', value)),
      team: 1,
    };
    const sixLeg = {
      id: 'canasta-plan-closing-six-leg',
      kind: 'leg',
      tiles: ['blue', 'green', 'red'].map((color) => tile(`canasta-plan-closing-six-${color}`, color, 6)),
      team: 1,
    };
    const yellowRun = {
      id: 'canasta-plan-closing-yellow-run',
      kind: 'run',
      tiles: [7, 8, 9].map((value) => tile(`canasta-plan-closing-yellow-${value}`, 'yellow', value)),
      team: 1,
    };
    const six = tile('canasta-plan-closing-yellow-six', 'yellow', 6);
    const lastTile = tile('canasta-plan-closing-blue-one', 'blue', 1);
    const next = runComputerTurn(computerState({
      hand: [six, lastTile],
      melds: [canasta, sixLeg, yellowRun],
      deadTaken: true,
      phase: 'play',
      mode: 'pairs',
    }));

    assert.equal(next.phase, 'round-over');
    assert.ok(next.melds.find((meld) => meld.id === yellowRun.id).tiles.some((item) => item.id === six.id));
    assert.equal(next.melds.find((meld) => meld.id === sixLeg.id).tiles.some((item) => item.id === six.id), false);
    assert.ok(next.discard.some((item) => item.id === lastTile.id));
  });

  it('permite agrandar una canasta para purificarla', () => {
    const impureRun = {
      id: 'computer-purify-canasta',
      kind: 'run',
      tiles: [tile('computer-purify-two', 'red', 2), ...[4, 5, 6, 7, 8, 9].map((value) =>
        tile(`computer-purify-existing-${value}`, 'red', value))],
      team: 1,
    };
    const three = tile('computer-purify-three', 'red', 3);
    const purified = runComputerTurn(computerState({
      hand: [three, tile('computer-purify-unmatched-blue', 'blue', 11), tile('computer-purify-unmatched-green', 'green', 12)],
      melds: [impureRun],
      phase: 'play',
    }));

    assert.equal(purified.melds[0].tiles.length, 8);
    assert.ok(purified.melds[0].tiles.some((item) => item.id === three.id));
    assert.equal(isPureMeld(purified.melds[0]), true);
  });

  it('permite agrandar una canasta de escalera si no hay otra opción de juego', () => {
    const wildcardRun = {
      id: 'computer-help-purify-canasta',
      kind: 'run',
      tiles: [tile('computer-help-purify-two', 'red', 2), ...[7, 8, 9, 10, 11, 12].map((value) =>
        tile(`computer-help-purify-existing-${value}`, 'red', value))],
      team: 1,
    };
    const thirteen = tile('computer-help-purify-thirteen', 'red', 13);
    const helped = runComputerTurn(computerState({
      hand: [thirteen, tile('computer-help-purify-unmatched-blue', 'blue', 4), tile('computer-help-purify-unmatched-green', 'green', 5)],
      melds: [wildcardRun],
      phase: 'play',
    }));
    assert.ok(helped.melds[0].tiles.some((item) => item.id === thirteen.id));
  });

  it('permite agrandar una canasta de escalera para ayudar a purificarla', () => {
    const usefulRun = {
      id: 'computer-useful-purify-canasta',
      kind: 'run',
      tiles: [tile('computer-useful-purify-two', 'red', 2), ...[7, 8, 9, 10, 11, 12, 13].map((value) =>
        tile(`computer-useful-purify-existing-${value}`, 'red', value))],
      team: 1,
    };
    const six = tile('computer-useful-purify-six-red', 'red', 6);
    const sixLeg = {
      id: 'computer-useful-purify-six-leg',
      kind: 'leg',
      tiles: ['blue', 'green', 'yellow'].map((color) => tile(`computer-useful-purify-leg-${color}`, color, 6)),
      team: 1,
    };
    const preferRun = runComputerTurn(computerState({
      hand: [six, tile('computer-useful-purify-unmatched-blue', 'blue', 4), tile('computer-useful-purify-unmatched-green', 'green', 5)],
      melds: [usefulRun, sixLeg],
      phase: 'play',
    }));
    assert.ok(preferRun.melds.find((meld) => meld.id === usefulRun.id).tiles.some((item) => item.id === six.id));
    assert.ok(preferRun.melds.find((meld) => meld.id === sixLeg.id).tiles.every((item) => item.id !== six.id));
  });

  it('prefiere extender otro juego si una canasta de escalera no tiene forma de purificarse', () => {
    const impossibleToPurifyRun = {
      id: 'computer-impossible-purify-canasta',
      kind: 'run',
      tiles: [tile('computer-impossible-purify-two-blue', 'blue', 2), ...[4, 5, 6, 7, 8, 9, 10].map((value) =>
        tile(`computer-impossible-purify-existing-${value}`, 'red', value))],
      team: 1,
    };
    const impossibleThree = tile('computer-impossible-purify-three-red', 'red', 3);
    const threeLeg = {
      id: 'computer-impossible-purify-three-leg',
      kind: 'leg',
      tiles: ['blue', 'green', 'yellow'].map((color) => tile(`computer-impossible-purify-leg-${color}`, color, 3)),
      team: 1,
    };
    const preferLeg = runComputerTurn(computerState({
      hand: [impossibleThree, tile('computer-impossible-purify-unmatched-blue', 'blue', 11), tile('computer-impossible-purify-unmatched-green', 'green', 12)],
      melds: [impossibleToPurifyRun, threeLeg],
      phase: 'play',
    }));
    assert.ok(preferLeg.melds.find((meld) => meld.id === threeLeg.id).tiles.some((item) => item.id === impossibleThree.id));
    assert.ok(preferLeg.melds.find((meld) => meld.id === impossibleToPurifyRun.id).tiles.every((item) => item.id !== impossibleThree.id));
  });

  it('termina la mano cuando el montón está vacío y no hay cinco fichas para levantar', () => {
    const hand = [tile('computer-cannot-lift-1', 'blue', 5), tile('computer-cannot-lift-2', 'green', 7)];
    const state = computerState({ hand, discard: [tile('computer-cannot-lift-discard-1', 'red', 9), tile('computer-cannot-lift-discard-2', 'yellow', 4)] });

    const next = runComputerTurn(state);

    assert.equal(next.phase, 'round-over');
    assert.match(next.result, /Terminó la mano/);
  });

  it('extiende una pierna con el mismo número y reserva el comodín', () => {
    const meld = {
      id: 'computer-leg-eights',
      kind: 'leg',
      tiles: [tile('leg-eight-red', 'red', 8), tile('leg-eight-blue', 'blue', 8), tile('leg-eight-green', 'green', 8)],
      team: 1,
    };
    const matching = tile('computer-leg-eight-yellow', 'yellow', 8);
    const wild = tile('computer-leg-wild-two', 'red', 2);
    const hand = [tile('computer-leg-unmatched-1', 'blue', 1), matching, tile('computer-leg-unmatched-9', 'green', 9), wild];
    const state = computerState({ hand, melds: [meld], phase: 'play' });

    const steps = runComputerTurnSteps(state);
    const next = runComputerTurn(state);

    assert.equal(steps.length, 2);
    assert.equal(steps[0].melds[0].tiles.length, 4);
    assert.equal(steps[1].currentPlayer, 0);
    assert.deepEqual(next, steps[1]);
    assert.ok(next.melds[0].tiles.some((item) => item.id === matching.id));
    assert.ok(next.melds[0].tiles.every((item) => item.id !== wild.id));
    assert.equal(next.melds[0].tiles.length, 4);
    assert.ok(next.players[1].hand.some((item) => item.id === wild.id));
  });

  it('extiende una escalera con el mismo color y reserva el comodín', () => {
    const meld = {
      id: 'computer-green-run',
      kind: 'run',
      tiles: [tile('run-existing-4', 'green', 4), tile('run-existing-5', 'green', 5), tile('run-existing-6', 'green', 6)],
      team: 1,
    };
    const matching = tile('computer-run-7-green', 'green', 7);
    const wild = tile('computer-run-joker', null, 0, 'joker');
    const unmatched = [tile('computer-run-unmatched-red-7', 'red', 7), tile('computer-run-unmatched-blue-12', 'blue', 12)];
    const state = computerState({ hand: [...unmatched, matching, wild], melds: [meld], phase: 'play' });

    const next = runComputerTurn(state);

    assert.ok(next.melds[0].tiles.some((item) => item.id === matching.id));
    assert.ok(next.melds[0].tiles.every((item) => item.id !== wild.id));
    assert.equal(next.melds[0].tiles.length, 4);
    assert.ok(next.players[1].hand.some((item) => item.id === wild.id));
    for (const item of unmatched) assert.ok(next.melds[0].tiles.every((meldTile) => meldTile.id !== item.id));
  });

  it('retiene las fichas que extienden una escalera para no bajar una escalera competidora cuando el perfil manipula', () => {
    const meld = {
      id: 'computer-yellow-run-4-7-manipulation',
      kind: 'run',
      tiles: [4, 5, 6, 7].map((value) => tile(`computer-yellow-existing-${value}`, 'yellow', value)),
      team: 1,
    };
    const competingRun = [6, 7, 8, 9].map((value) =>
      tile(`computer-yellow-competing-${value}`, 'yellow', value));
    const independentLeg = ['red', 'blue', 'green'].map((color) =>
      tile(`computer-independent-leg-${color}`, color, 10));
    const eight = competingRun.find((item) => item.value === 8);
    const nine = competingRun.find((item) => item.value === 9);
    const profile = AI_PROFILES.find((item) => item.id === 'daneel-olivaw');
    const next = runComputerTurn(computerState({
      hand: [
        ...competingRun,
        ...independentLeg,
        tile('computer-yellow-unmatched-blue-three', 'blue', 3),
      ],
      melds: [meld],
      phase: 'play',
    }), profile.preferences, () => 0.1);

    assert.equal(next.melds.length, 2);
    assert.equal(next.melds.find((candidate) => candidate.id === meld.id).tiles.length, 4);
    const laidLeg = next.melds.find((candidate) => candidate.id !== meld.id);
    assert.equal(laidLeg.kind, 'leg');
    assert.ok(independentLeg.every((item) =>
      laidLeg.tiles.some((meldTile) => meldTile.id === item.id)));
    assert.ok(next.players[1].hand.some((item) => item.id === eight.id));
    assert.ok(next.players[1].hand.some((item) => item.id === nine.id));
  });

  it('extiende la escalera antes de bajar otra cuando el perfil no manipula', () => {
    const meld = {
      id: 'computer-yellow-run-4-7-no-manipulation',
      kind: 'run',
      tiles: [4, 5, 6, 7].map((value) => tile(`computer-yellow-plain-existing-${value}`, 'yellow', value)),
      team: 1,
    };
    const competingRun = [6, 7, 8, 9].map((value) =>
      tile(`computer-yellow-plain-competing-${value}`, 'yellow', value));
    const profile = AI_PROFILES.find((item) => item.id === 'computer');
    const next = runComputerTurn(computerState({
      hand: [...competingRun, tile('computer-yellow-plain-unmatched-blue-three', 'blue', 3)],
      melds: [meld],
      phase: 'play',
    }), profile.preferences, () => 0.99);

    const extendedRun = next.melds.find((candidate) => candidate.id === meld.id);
    assert.equal(extendedRun.tiles.length, 6);
    assert.ok(competingRun.slice(2).every((item) =>
      extendedRun.tiles.some((meldTile) => meldTile.id === item.id)));
    assert.equal(next.melds.length, 1);
  });

  it('no baja una escalera con comodín ni una pierna de #2 si no dan un beneficio inmediato', () => {
    const joker = tile('computer-retained-run-joker', null, 0, 'joker');
    const jokerRun = computerState({
      hand: [
        tile('computer-retained-run-five', 'red', 5),
        tile('computer-retained-run-six', 'red', 6),
        joker,
        tile('computer-retained-run-unrelated', 'blue', 11),
      ],
      phase: 'play',
    });
    const twos = [
      tile('computer-retained-leg-two-red', 'red', 2),
      tile('computer-retained-leg-two-blue', 'blue', 2),
      tile('computer-retained-leg-two-green', 'green', 2),
    ];
    const twoLeg = computerState({
      hand: [...twos, tile('computer-retained-leg-unrelated', 'yellow', 13)],
      phase: 'play',
    });

    const jokerSteps = runComputerTurnSteps(
      jokerRun,
      { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 0 },
      () => 0.99,
    );
    const twoSteps = runComputerTurnSteps(twoLeg);

    assert.equal(jokerSteps.some((step) => step.melds.length > 0), false);
    assert.ok(jokerSteps.at(-1).players[1].hand.some((item) => item.id === joker.id));
    assert.equal(twoSteps.some((step) => step.melds.length > 0), false);
    assert.ok(twos.every((two) => twoSteps.at(-1).players[1].hand.some((item) => item.id === two.id)));
  });

  it('no baja escaleras de 3 o 4 fichas con dos comodines si no ayudan a tomar el muerto o cerrar', () => {
    for (const mode of ['individual', 'pairs']) {
      for (const extraWild of [
        tile(`short-double-wild-joker-${mode}`, null, 0, 'joker'),
        tile(`short-double-wild-two-${mode}`, 'green', 2),
      ]) {
        for (const length of [3, 4]) {
          const naturalTwo = tile(`short-double-wild-natural-two-${mode}-${extraWild.id}-${length}`, 'blue', 2);
          const four = tile(`short-double-wild-four-${mode}-${extraWild.id}-${length}`, 'blue', 4);
          const five = tile(`short-double-wild-five-${mode}-${extraWild.id}-${length}`, 'blue', 5);
          const hand = [
            naturalTwo,
            four,
            ...(length === 4 ? [five] : []),
            extraWild,
            tile(`short-double-wild-unmatched-one-${mode}-${extraWild.id}-${length}`, 'red', 11),
            tile(`short-double-wild-unmatched-two-${mode}-${extraWild.id}-${length}`, 'yellow', 9),
            tile(`short-double-wild-unmatched-three-${mode}-${extraWild.id}-${length}`, 'green', 12),
          ];
          const steps = runComputerTurnSteps(computerState({
            hand,
            phase: 'play',
            mode,
          }));

          assert.equal(steps.some((step) => step.melds.some((meld) =>
            meld.kind === 'run'
            && meld.tiles.length <= 4
            && [naturalTwo, extraWild].every((wild) =>
              meld.tiles.some((meldTile) => meldTile.id === wild.id)))), false,
          `${mode}: no debe bajar una escalera de ${length} fichas con #2 natural y ${extraWild.kind}`);
        }
      }
    }
  });

  it('baja escaleras con comodín requerido y reserva el que no hace falta', () => {
    const makeState = (values, mode) => {
      const runTiles = values.map((value, index) => value === null
        ? tile(`pair-wild-joker-${values.join('-')}-${index}`, null, 0, 'joker')
        : tile(`pair-wild-run-${values.join('-')}-${index}`, value === 2 ? 'blue' : 'red', value));
      return {
        runTiles,
        state: computerState({
          hand: [
            ...runTiles,
            tile(`pair-wild-unmatched-blue-${values.join('-')}`, 'blue', 11),
            tile(`pair-wild-unmatched-yellow-${values.join('-')}`, 'yellow', 12),
            tile(`pair-wild-unmatched-green-${values.join('-')}`, 'green', 10),
            tile(`pair-wild-unmatched-red-${values.join('-')}`, 'red', 9),
            tile(`pair-wild-unmatched-blue-two-${values.join('-')}`, 'blue', 1),
          ],
          phase: 'play',
          mode,
        }),
      };
    };
    const containsFullRun = (steps, runTiles) => steps.some((step) => step.melds.some((meld) =>
      runTiles.every((runTile) => meld.tiles.some((item) => item.id === runTile.id))));
    const allowedSequences = [[5, 2, 7], [2, 5, 6], [4, 5, 2, 7]];
    for (const mode of ['pairs', 'individual']) {
      for (const sequence of allowedSequences) {
        const { runTiles, state } = makeState(sequence, mode);
        const steps = runComputerTurnSteps(state, runWildPreferences());
        assert.equal(containsFullRun(steps, runTiles), true, `${mode}: debe bajar la escalera ${sequence.join('-')}`);
      }

      for (const sequence of [[4, 5, 6, 2], [2, 4, 5, 6]]) {
        const { runTiles, state } = makeState(sequence, mode);
        const steps = runComputerTurnSteps(state, runWildPreferences());
        assert.equal(containsFullRun(steps, runTiles), false, `${mode}: debe reservar el comodín de ${sequence.join('-')}`);
      }

      for (const sequence of [[5, null, 7], [null, 5, 6], [4, 5, null, 7]]) {
        const { runTiles, state } = makeState(sequence, mode);
        const steps = runComputerTurnSteps(state, runWildPreferences());
        assert.equal(containsFullRun(steps, runTiles), true, `${mode}: debe usar el comodín requerido de ${sequence.join('-')}`);
      }

      for (const sequence of [[4, 5, 6, null], [null, 5, 6, 7]]) {
        const { runTiles, state } = makeState(sequence, mode);
        const steps = runComputerTurnSteps(state, runWildPreferences());
        assert.equal(containsFullRun(steps, runTiles), false, `${mode}: debe reservar el comodín de ${sequence.join('-')}`);
      }
    }

    const individual = runComputerTurnSteps(makeState([5, 2, 7], 'individual').state, runWildPreferences());
    assert.equal(individual.some((step) => step.melds.length > 0), true);
  });

  it('aplica la probabilidad del perfil al reservar comodines prescindibles en escaleras', () => {
    for (const mode of ['pairs', 'individual']) {
      const naturalTwo = tile(`run-reserve-probability-natural-two-${mode}`, 'red', 2);
      const wild = tile(`run-reserve-probability-wild-${mode}`, null, 0, 'joker');
      const runTiles = [
        naturalTwo,
        tile(`run-reserve-probability-four-${mode}`, 'red', 4),
        tile(`run-reserve-probability-five-${mode}`, 'red', 5),
        tile(`run-reserve-probability-six-${mode}`, 'red', 6),
        wild,
      ];
      const state = computerState({
        hand: [
          ...runTiles,
          tile(`run-reserve-probability-unmatched-one-${mode}`, 'blue', 11),
          tile(`run-reserve-probability-unmatched-two-${mode}`, 'yellow', 12),
          tile(`run-reserve-probability-unmatched-three-${mode}`, 'green', 10),
          tile(`run-reserve-probability-unmatched-four-${mode}`, 'red', 9),
        ],
        phase: 'play',
        mode,
      });
      const meldsWhenReserving = runComputerTurnSteps(state, runWildPreferences(0.5), () => 0)
        .flatMap((step) => step.melds);
      const meldsWhenNotReserving = runComputerTurnSteps(state, runWildPreferences(0.5), () => 0.9)
        .flatMap((step) => step.melds);

      assert.equal(meldsWhenReserving.some((meld) =>
        meld.kind === 'run' && runTiles.every((runTile) =>
          meld.tiles.some((item) => item.id === runTile.id))), false, mode);
      assert.equal(meldsWhenNotReserving.some((meld) =>
        meld.kind === 'run' && runTiles.every((runTile) =>
          meld.tiles.some((item) => item.id === runTile.id))), true, mode);
    }
  });

  it('reserva el comodín adicional cuando con uno solo ya forma una escalera', () => {
    const wilds = [
      tile('pair-natural-two-special-joker', null, 0, 'joker'),
      tile('pair-natural-two-off-color-two', 'green', 2),
    ];

    for (const mode of ['pairs', 'individual']) {
      for (const wild of wilds) {
        const naturalTwo = tile(`pair-natural-two-${mode}-${wild.id}`, 'blue', 2);
        const four = tile(`pair-natural-four-${mode}-${wild.id}`, 'blue', 4);
        const five = tile(`pair-natural-five-${mode}-${wild.id}`, 'blue', 5);
        const state = computerState({
          hand: [
            wild,
            naturalTwo,
            four,
            five,
            tile(`pair-natural-unmatched-${mode}-${wild.id}`, 'red', 11),
            tile(`pair-natural-unmatched-two-${mode}-${wild.id}`, 'green', 12),
            tile(`pair-natural-unmatched-three-${mode}-${wild.id}`, 'yellow', 9),
          ],
          phase: 'play',
          mode,
        });
        const steps = runComputerTurnSteps(state, runWildPreferences());
        const runs = steps.flatMap((step) => step.melds).filter((meld) =>
          meld.kind === 'run'
          && [naturalTwo, four, five].every((item) =>
            meld.tiles.some((meldTile) => meldTile.id === item.id)));

        assert.ok(runs.some((meld) => meld.tiles.length === 3), mode);
        assert.ok(runs.every((meld) => !meld.tiles.some((item) => item.id === wild.id)), mode);
        assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === wild.id), mode);
      }
    }
  });

  it('reserva el #2 aunque pueda bajarlo en su posición natural', () => {
    const wilds = [
      tile('pair-natural-alternative-joker', null, 0, 'joker'),
      tile('pair-natural-alternative-off-color-two', 'green', 2),
    ];

    for (const mode of ['pairs', 'individual']) {
      for (const wild of wilds) {
        const naturalTiles = [2, 3, 4, 5].map((value) =>
          tile(`pair-natural-alternative-${mode}-${wild.id}-${value}`, 'blue', value));
        const steps = runComputerTurnSteps(computerState({
          hand: [
            wild,
            ...naturalTiles,
            tile(`pair-natural-alternative-unmatched-${mode}-${wild.id}`, 'red', 11),
            tile(`pair-natural-alternative-unmatched-two-${mode}-${wild.id}`, 'yellow', 9),
          ],
          phase: 'play',
          mode,
        }), runWildPreferences());
        const naturalRun = steps.flatMap((step) => step.melds).find((meld) =>
          meld.kind === 'run'
          && naturalTiles.slice(1).every((item) =>
            meld.tiles.some((meldTile) => meldTile.id === item.id)));

        assert.ok(naturalRun, mode);
        assert.equal(naturalRun.tiles.length, 3);
        assert.ok(!naturalRun.tiles.some((item) => item.id === naturalTiles[0].id));
        assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === naturalTiles[0].id));
        assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === wild.id));
      }
    }
  });

  it('permite la canasta de escalera con #2 natural y comodín especial o #2 de otro color', () => {
    const wilds = [
      tile('pair-natural-canasta-joker', null, 0, 'joker'),
      tile('pair-natural-canasta-off-color-two', 'green', 2),
    ];

    for (const mode of ['pairs', 'individual']) {
      for (const wild of wilds) {
        const naturalTiles = [2, 3, 4, 5, 6, 8].map((value) =>
          tile(`pair-natural-canasta-${mode}-${wild.id}-${value}`, 'blue', value));
        const steps = runComputerTurnSteps(computerState({
          hand: [...naturalTiles, wild],
          phase: 'play',
          mode,
        }), runWildPreferences());

        assert.ok(steps.some((step) => step.melds.some((meld) =>
          meld.kind === 'run'
          && isCanasta(meld)
          && meld.tiles.some((item) => item.id === wild.id)
          && meld.tiles.some((item) => item.id === naturalTiles[0].id))), mode);
      }
    }
  });

  it('permite bajar esa escalera impura cuando habilita la toma directa del muerto', () => {
    const wilds = [
      tile('pair-natural-dead-joker', null, 0, 'joker'),
      tile('pair-natural-dead-off-color-two', 'green', 2),
    ];
    const dead = Array.from({ length: 11 }, (_, index) =>
      tile(`pair-natural-dead-pile-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], index + 1));

    for (const mode of ['pairs', 'individual']) {
      for (const wild of wilds) {
        const naturalTwo = tile(`pair-natural-dead-two-${mode}-${wild.id}`, 'blue', 2);
        const four = tile(`pair-natural-dead-four-${mode}-${wild.id}`, 'blue', 4);
        const five = tile(`pair-natural-dead-five-${mode}-${wild.id}`, 'blue', 5);
        const steps = runComputerTurnSteps(computerState({
          hand: [naturalTwo, four, five, wild],
          deadPiles: [[], dead],
          phase: 'play',
          mode,
        }), runWildPreferences());
        const deadTakingStep = steps.find((step) => step.players[1].deadTaken);

        assert.ok(deadTakingStep, mode);
        assert.ok(deadTakingStep.melds.some((meld) =>
          meld.kind === 'run' && meld.tiles.some((item) => item.id === wild.id)), mode);
      }
    }
  });

  it('Data convierte una escalera verde 3-7 en canasta pura con el 1 y el 2 del pozo', () => {
    const greenRun = {
      id: 'data-pure-green-run',
      kind: 'run',
      tiles: [3, 4, 5, 6, 7].map((value) =>
        tile(`data-pure-green-${value}`, 'green', value)),
      team: 1,
    };
    const joker = tile('joker', null, 0, 'joker');
    const yellowRun = {
      id: 'data-yellow-run',
      kind: 'run',
      tiles: [3, 4, 5, 6, 7, 9, 10].map((value) =>
        tile(`data-yellow-${value}`, 'yellow', value)).concat(joker),
      team: 1,
    };
    const twelveLeg = {
      id: 'data-twelve-leg',
      kind: 'leg',
      tiles: ['green', 'blue', 'red', 'yellow', 'blue'].map((color, index) =>
        tile(`data-twelve-${index}`, color, 12)),
      team: 1,
    };
    const redTwelve = tile('red-12-1', 'red', 12);
    const greenOneInPile = tile('green-1-1', 'green', 1);
    const yellowEight = tile('yellow-8-1', 'yellow', 8);
    const greenOne = tile('green-1-0', 'green', 1);
    const greenTwo = tile('green-2-1', 'green', 2);
    const state = computerState({
      hand: [
        tile('blue-13-0', 'blue', 13),
        tile('blue-13-1', 'blue', 13),
        greenOne,
        greenTwo,
      ],
      melds: [greenRun, yellowRun, twelveLeg],
      stock: [],
      discard: [redTwelve, greenOneInPile, yellowEight],
      deadTaken: true,
      opponentDeadTaken: true,
      phase: 'draw',
      mode: 'pairs',
    });
    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const dataState = {
      ...state,
      players: state.players.map((player) =>
        player.id === 1 ? { ...player, aiProfileId: 'data' } : player),
    };

    const next = runComputerTurn(dataState, dataProfile.preferences, () => 0.99);
    const completedGreenRun = next.melds.find((meld) => meld.id === greenRun.id);

    assert.ok(completedGreenRun.tiles.some((item) => item.id === greenOne.id));
    assert.ok(completedGreenRun.tiles.some((item) => item.id === greenTwo.id));
    assert.equal(isPureMeld(completedGreenRun), true);
    assert.equal(completedGreenRun.tiles.length, 7);
  });

  it('reserva el comodín de una escalera aunque el rival haya levantado el muerto', () => {
    const joker = tile('pair-support-joker', null, 0, 'joker');
    const leg = {
      id: 'pair-support-leg',
      kind: 'leg',
      tiles: ['red', 'blue', 'green', 'yellow', 'red'].map((color, index) => tile(`pair-support-leg-${index}`, color, 8)),
      team: 1,
    };
    const run = {
      id: 'pair-support-run',
      kind: 'run',
      tiles: [4, 5, 6, 7, 8].map((value) => tile(`pair-support-run-${value}`, 'red', value)),
      team: 1,
    };
    for (const mode of ['pairs', 'individual']) {
      const state = computerState({
        hand: [joker, tile(`pair-support-unmatched-blue-${mode}`, 'blue', 11), tile(`pair-support-unmatched-green-${mode}`, 'green', 12)],
        melds: [run],
        opponentDeadTaken: true,
        phase: 'play',
        mode,
      });

      const steps = runComputerTurnSteps(state, runWildPreferences());
      assert.equal(steps.some((step) => step.melds.some((meld) =>
        meld.id === run.id && meld.tiles.some((item) => item.id === joker.id))), false, mode);
      assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === joker.id), mode);

      const two = tile(`pair-support-two-${mode}`, 'blue', 2);
      const twoSteps = runComputerTurnSteps(computerState({
        hand: [two, tile(`pair-support-two-blue-${mode}`, 'blue', 11), tile(`pair-support-two-green-${mode}`, 'green', 12)],
        melds: [leg, run],
        opponentDeadTaken: true,
        phase: 'play',
        mode,
      }), runWildPreferences());
      assert.equal(twoSteps.some((step) => step.melds.some((meld) =>
        meld.id === run.id && meld.tiles.some((item) => item.id === two.id))), false, mode);

      const twoWithOnlyLegSteps = runComputerTurnSteps(computerState({
        hand: [two, tile(`pair-support-only-leg-blue-${mode}`, 'blue', 11), tile(`pair-support-only-leg-green-${mode}`, 'green', 12)],
        melds: [leg],
        opponentDeadTaken: true,
        phase: 'play',
        mode,
      }), runWildPreferences());
      if (mode === 'pairs') {
        const twoLegMeld = twoWithOnlyLegSteps.flatMap((step) => step.melds).find((meld) => meld.tiles.some((item) => item.id === two.id));
        assert.ok(twoLegMeld, mode);
        assert.equal(twoLegMeld.id, leg.id);
      }

      const withoutDeadTaken = runComputerTurnSteps(computerState({
        hand: [joker, tile(`pair-support-no-dead-blue-${mode}`, 'blue', 11), tile(`pair-support-no-dead-green-${mode}`, 'green', 12)],
        melds: [run],
        phase: 'play',
        mode,
      }), runWildPreferences());
      assert.equal(withoutDeadTaken.some((step) => step.melds.some((meld) => meld.tiles.some((item) => item.id === joker.id))), false, mode);
    }
  });

  it('extiende una escalera existente con la ficha natural y reserva el comodín para otras jugadas', () => {
    const joker = tile('pair-extension-reserve-joker', null, 0, 'joker');
    const naturalEight = tile('pair-extension-reserve-eight', 'red', 8);
    const run = {
      id: 'pair-extension-reserve-run',
      kind: 'run',
      tiles: [4, 5, 6, 7].map((value) =>
        tile(`pair-extension-reserve-run-${value}`, 'red', value)),
      team: 1,
    };
    for (const mode of ['pairs', 'individual']) {
      const steps = runComputerTurnSteps(computerState({
        hand: [
          joker,
          naturalEight,
          tile(`pair-extension-reserve-unmatched-${mode}`, 'yellow', 12),
          tile(`pair-extension-reserve-unmatched-two-${mode}`, 'green', 11),
          tile(`pair-extension-reserve-unmatched-three-${mode}`, 'blue', 13),
        ],
        melds: [run],
        opponentDeadTaken: true,
        phase: 'play',
        mode,
      }), runWildPreferences());
      const extendedRun = steps.at(-1).melds.find((meld) => meld.id === run.id);

      assert.ok(extendedRun.tiles.some((item) => item.id === naturalEight.id), mode);
      assert.equal(extendedRun.tiles.some((item) => item.id === joker.id), false, mode);
      assert.ok(steps.at(-1).players[1].hand.some((item) => item.id === joker.id), mode);
    }
  });

  it('permite completar una canasta pura de seis fichas con un comodín en parejas', () => {
    const joker = tile('pair-canasta-joker', null, 0, 'joker');
    const run = {
      id: 'pair-six-run',
      kind: 'run',
      tiles: [3, 4, 5, 6, 7, 8].map((value) => tile(`pair-six-run-${value}`, 'red', value)),
      team: 1,
    };
    const state = computerState({
      hand: [joker, tile('pair-six-unmatched-blue', 'blue', 11), tile('pair-six-unmatched-green', 'green', 12)],
      melds: [run],
      opponentDeadTaken: true,
      phase: 'play',
      mode: 'pairs',
    });

    const steps = runComputerTurnSteps(state);

    assert.ok(steps.some((step) => step.melds.some((meld) => meld.id === run.id && meld.tiles.length === 7)));
  });

  it('baja un juego con comodín para tomar directamente el muerto', () => {
    const joker = tile('computer-dead-joker', null, 0, 'joker');
    const dead = Array.from({ length: 11 }, (_, index) => tile(`computer-dead-tile-${index}`, 'yellow', index + 3));
    const state = computerState({
      hand: [tile('computer-dead-run-five', 'red', 5), tile('computer-dead-run-six', 'red', 6), joker],
      deadPiles: [[], dead],
      phase: 'play',
    });

    const steps = runComputerTurnSteps(state, { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 1 });

    assert.equal(steps[0].players[1].deadTaken, true);
    assert.ok(steps[0].melds[0].tiles.some((item) => item.id === joker.id));
    assert.equal(steps[0].players[1].hand.length, dead.length);
  });

  it('permite extender con un comodín si eso toma directamente el muerto', () => {
    const joker = tile('computer-extension-dead-joker', null, 0, 'joker');
    const dead = Array.from({ length: 11 }, (_, index) => tile(`computer-extension-dead-tile-${index}`, 'yellow', index + 3));
    const meld = {
      id: 'computer-extension-dead-run',
      kind: 'run',
      tiles: [4, 5, 6].map((value) => tile(`computer-extension-dead-run-${value}`, 'red', value)),
      team: 1,
    };
    const state = computerState({ hand: [joker], melds: [meld], deadPiles: [[], dead], phase: 'play' });

    const steps = runComputerTurnSteps(state);

    assert.equal(steps[0].players[1].deadTaken, true);
    assert.ok(steps[0].melds[0].tiles.some((item) => item.id === joker.id));
    assert.equal(steps[0].players[1].hand.length, dead.length);
  });

  it('extiende con comodín extremo cuando eso permite tomar el muerto directamente', () => {
    const yellowSeven = tile('computer-pairs-dead-yellow-seven', 'yellow', 7);
    const run = {
      id: 'computer-pairs-dead-wild-run',
      kind: 'run',
      tiles: [
        tile('computer-pairs-dead-red-two', 'red', 2),
        tile('computer-pairs-dead-yellow-five', 'yellow', 5),
        tile('computer-pairs-dead-yellow-six', 'yellow', 6),
      ],
      team: 1,
    };
    const dead = Array.from({ length: 11 }, (_, index) =>
      tile(`computer-pairs-dead-pile-${index}`, 'blue', index + 3));
    for (const mode of ['pairs', 'individual']) {
      const initial = computerState({
        hand: [
          yellowSeven,
          ...['red', 'blue', 'green'].map((color) =>
            tile(`computer-pairs-dead-eight-${mode}-${color}`, color, 8)),
        ],
        melds: [run],
        deadPiles: [[], dead],
        phase: 'play',
        mode,
      });
      const state = {
        ...initial,
        players: initial.players.map((player) => player.id === 1
          ? { ...player, aiProfileId: 'data' }
          : player),
      };
      const steps = runComputerTurnSteps(
        state,
        AI_PROFILES.find((profile) => profile.id === 'data').preferences,
        () => 0,
      );
      const deadTakingStep = steps.find((step) => step.players[1].deadTaken);

      assert.ok(deadTakingStep, mode);
      assert.equal(deadTakingStep.players[1].indirectDead, false, mode);
      assert.ok(deadTakingStep.melds.find((meld) => meld.id === run.id).tiles.some((item) => item.id === yellowSeven.id), mode);
    }
  });

  it('extiende con comodín extremo cuando eso permite cerrar', () => {
    const yellowSeven = tile('computer-pairs-close-yellow-seven', 'yellow', 7);
    const run = {
      id: 'computer-pairs-close-wild-run',
      kind: 'run',
      tiles: [
        tile('computer-pairs-close-red-two', 'red', 2),
        tile('computer-pairs-close-yellow-five', 'yellow', 5),
        tile('computer-pairs-close-yellow-six', 'yellow', 6),
      ],
      team: 1,
    };
    const canasta = {
      id: 'computer-pairs-close-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`computer-pairs-close-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 13)),
      team: 1,
    };
    for (const mode of ['pairs', 'individual']) {
      const initial = computerState({
        hand: [yellowSeven, tile(`computer-pairs-close-green-one-${mode}`, 'green', 1)],
        melds: [run, canasta],
        deadTaken: true,
        phase: 'play',
        mode,
      });
      const state = {
        ...initial,
        players: initial.players.map((player) => player.id === 1
          ? { ...player, aiProfileId: 'data' }
          : player),
      };
      const next = runComputerTurn(
        state,
        AI_PROFILES.find((profile) => profile.id === 'data').preferences,
        () => 0,
      );

      assert.equal(next.phase, 'round-over', mode);
      assert.ok(next.melds.find((meld) => meld.id === run.id).tiles.some((item) => item.id === yellowSeven.id), mode);
    }
  });

  it('encadena varias combinaciones con comodín para tomar directamente el muerto ignorando layMeldProbability y retencion de juegos', () => {
    const dead = Array.from({ length: 11 }, (_, index) => tile(`computer-sequence-dead-${index}`, 'yellow', index + 3));
    const twelveLeg = {
      id: 'computer-sequence-twelve-leg',
      kind: 'leg',
      tiles: [
        tile('computer-sequence-red-twelve', 'red', 12),
        tile('computer-sequence-blue-twelve', 'blue', 12),
        tile('computer-sequence-yellow-twelve', 'yellow', 12),
      ],
      team: 1,
    };
    const state = computerState({
      hand: [
        tile('computer-sequence-yellow-four', 'yellow', 4),
        tile('computer-sequence-yellow-two', 'yellow', 2),
        tile('computer-sequence-blue-two', 'blue', 2),
        tile('computer-sequence-red-four', 'red', 4),
        tile('computer-sequence-blue-thirteen', 'blue', 13),
        tile('computer-sequence-green-four', 'green', 4),
        tile('computer-sequence-green-eight', 'green', 8),
        tile('computer-sequence-green-thirteen', 'green', 13),
      ],
      melds: [twelveLeg],
      discard: [
        tile('computer-sequence-green-twelve-one', 'green', 12),
        tile('computer-sequence-green-seven', 'green', 7),
        tile('computer-sequence-green-twelve-two', 'green', 12),
      ],
      stock: [tile('computer-sequence-stock', 'red', 10)],
      deadPiles: [[], dead],
    });

    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const dataState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'data' } : player),
    };
    const steps = runComputerTurnSteps(dataState, dataProfile.preferences, () => 0.99);

    const deadTakenStep = steps.find((step) => step.players[1].deadTaken);

    assert.ok(deadTakenStep);
    assert.equal(deadTakenStep.players[1].hand.length, dead.length);
    assert.ok(deadTakenStep.melds.some((meld) =>
      meld.kind === 'leg' && meld.tiles.some((item) => item.id === 'computer-sequence-blue-thirteen')
        && meld.tiles.some((item) => item.id === 'computer-sequence-green-thirteen')));
    assert.ok(deadTakenStep.melds.some((meld) =>
      meld.kind === 'run' && meld.tiles.some((item) => item.id === 'computer-sequence-green-seven')
        && meld.tiles.some((item) => item.id === 'computer-sequence-green-eight')));
    assert.equal(deadTakenStep.melds.find((meld) => meld.id === twelveLeg.id).tiles.length, 5);
  });

  it('encadena combinaciones naturales para tomar el muerto ignorando layMeldProbability', () => {
    const dead = Array.from({ length: 11 }, (_, index) => tile(`computer-natural-dead-${index}`, 'yellow', index + 3));
    const twelveLeg = {
      id: 'computer-natural-twelve-leg',
      kind: 'leg',
      tiles: [
        tile('computer-natural-red-twelve', 'red', 12),
        tile('computer-natural-blue-twelve', 'blue', 12),
        tile('computer-natural-yellow-twelve', 'yellow', 12),
      ],
      team: 1,
    };
    const state = computerState({
      hand: [
        tile('computer-natural-yellow-four', 'yellow', 4),
        tile('computer-natural-red-four', 'red', 4),
        tile('computer-natural-green-four', 'green', 4),
        tile('computer-natural-red-thirteen', 'red', 13),
        tile('computer-natural-blue-thirteen', 'blue', 13),
        tile('computer-natural-yellow-thirteen', 'yellow', 13),
        tile('computer-natural-green-five', 'green', 5),
        tile('computer-natural-green-six', 'green', 6),
      ],
      melds: [twelveLeg],
      discard: [
        tile('computer-natural-green-twelve-one', 'green', 12),
        tile('computer-natural-green-seven', 'green', 7),
        tile('computer-natural-green-twelve-two', 'green', 12),
      ],
      stock: [tile('computer-natural-stock', 'red', 10)],
      deadPiles: [[], dead],
    });
    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const dataState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'data' } : player),
    };

    const steps = runComputerTurnSteps(dataState, dataProfile.preferences, () => 0.99);
    const deadTakenStep = steps.find((step) => step.players[1].deadTaken);

    assert.ok(deadTakenStep);
    assert.equal(deadTakenStep.players[1].hand.length, dead.length);
    assert.ok(deadTakenStep.melds.every((meld) =>
      meld.tiles.every((item) => item.value !== 2 && item.kind !== 'joker')));
  });

  it('cierra con una canasta larga aunque layMeldProbability del perfil la rechazaría', () => {
    const state = computerState({
      hand: [
        tile('computer-long-close-red-eight-one', 'red', 8),
        tile('computer-long-close-red-eight-two', 'red', 8),
        tile('computer-long-close-blue-eight-one', 'blue', 8),
        tile('computer-long-close-blue-eight-two', 'blue', 8),
        tile('computer-long-close-green-eight-one', 'green', 8),
        tile('computer-long-close-yellow-eight-one', 'yellow', 8),
        tile('computer-long-close-yellow-eight-two', 'yellow', 8),
      ],
      deadTaken: true,
      phase: 'play',
    });
    const dataProfile = AI_PROFILES.find((profile) => profile.id === 'data');
    const dataState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'data' } : player),
    };

    const next = runComputerTurn(dataState, dataProfile.preferences, () => 0.99);

    assert.equal(next.phase, 'round-over');
    assert.equal(next.melds[0].tiles.length, 7);
  });

  it('reconoce una canasta de escalera con vuelta del #1 al evaluar el cierre', () => {
    const state = computerState({
      hand: [8, 9, 10, 11, 12, 13, 1].map((value) => tile(`computer-run-canasta-${value}`, 'green', value)),
      deadTaken: true,
      phase: 'play',
    });

    const next = runComputerTurn(state, { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 0 });

    assert.equal(next.phase, 'round-over');
    assert.equal(next.melds[0].kind, 'run');
    assert.equal(next.melds[0].tiles.length, 7);
  });

  it('encadena juegos naturales para cortar aunque el perfil retenga juegos largos', () => {
    const canasta = {
      id: 'computer-natural-chain-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`computer-natural-chain-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 12)),
      team: 1,
    };
    const state = computerState({
      hand: [
        ...[3, 4, 5, 6, 7].map((value) => tile(`computer-natural-chain-run-${value}`, 'red', value)),
        tile('computer-natural-chain-leg-yellow', 'yellow', 8),
        tile('computer-natural-chain-leg-blue', 'blue', 8),
        tile('computer-natural-chain-leg-green', 'green', 8),
      ],
      melds: [canasta],
      deadTaken: true,
      phase: 'play',
    });
    const daneelProfile = AI_PROFILES.find((profile) => profile.id === 'daneel-olivaw');
    const daneelState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'daneel-olivaw' } : player),
    };

    const next = runComputerTurn(daneelState, daneelProfile.preferences, () => 0.99);

    assert.equal(next.phase, 'round-over');
    assert.ok(next.melds.some((meld) => meld.tiles.length === 5 && meld.tiles.some((item) => item.id === 'computer-natural-chain-run-3')));
    assert.ok(next.melds.some((meld) => meld.kind === 'leg' && meld.tiles.length === 3));
    assert.equal(next.players[1].hand.length, 0);
  });

  it('encadena juegos con comodín para cortar aunque el perfil retenga juegos largos', () => {
    const canasta = {
      id: 'computer-wild-chain-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) =>
        tile(`computer-wild-chain-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 12)),
      team: 1,
    };
    const joker = tile('computer-wild-chain-joker', null, 0, 'joker');
    const state = computerState({
      hand: [
        joker,
        ...[4, 5, 6, 7].map((value) => tile(`computer-wild-chain-run-${value}`, 'red', value)),
        tile('computer-wild-chain-leg-yellow', 'yellow', 8),
        tile('computer-wild-chain-leg-blue', 'blue', 8),
        tile('computer-wild-chain-leg-green', 'green', 8),
      ],
      melds: [canasta],
      deadTaken: true,
      phase: 'play',
    });
    const daneelProfile = AI_PROFILES.find((profile) => profile.id === 'daneel-olivaw');
    const daneelState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'daneel-olivaw' } : player),
    };

    const next = runComputerTurn(daneelState, daneelProfile.preferences, () => 0.99);

    assert.equal(next.phase, 'round-over');
    assert.ok(next.melds.some((meld) =>
      meld.kind === 'run' && meld.tiles.length === 5 && meld.tiles.some((item) => item.id === joker.id)));
    assert.ok(next.melds.some((meld) => meld.kind === 'leg' && meld.tiles.length === 3));
    assert.equal(next.players[1].hand.length, 0);
  });

  it('permite bajar un juego con comodín cuando la jugada cierra', () => {
    const joker = tile('computer-meld-cut-joker', null, 0, 'joker');
    const canasta = {
      id: 'computer-existing-canasta',
      kind: 'leg',
      tiles: Array.from({ length: 7 }, (_, index) => tile(`computer-existing-canasta-${index}`, ['red', 'blue', 'green', 'yellow'][index % 4], 8)),
      team: 1,
    };
    const state = computerState({
      hand: [
        tile('computer-meld-cut-five', 'red', 5),
        tile('computer-meld-cut-six', 'red', 6),
        joker,
        tile('computer-meld-cut-discard', 'blue', 12),
      ],
      melds: [canasta],
      deadTaken: true,
      phase: 'play',
    });

    const next = runComputerTurn(state, { ...DEFAULT_AI_PREFERENCES, layMeldProbability: 1 });

    assert.equal(next.phase, 'round-over');
    assert.ok(next.melds.some((meld) => meld.tiles.some((item) => item.id === joker.id)));
  });

  it('permite sumar un comodín cuando la jugada completa canasta y cierra', () => {
    const joker = tile('computer-cut-joker', null, 0, 'joker');
    const meld = {
      id: 'computer-cut-run',
      kind: 'run',
      tiles: [1, 2, 3, 4, 5, 6].map((value) => tile(`computer-cut-run-${value}`, 'red', value)),
      team: 1,
    };
    const state = computerState({ hand: [joker], melds: [meld], deadTaken: true, phase: 'play' });

    const next = runComputerTurn(state);

    assert.equal(next.phase, 'round-over');
    assert.equal(next.melds[0].tiles.length, 7);
    assert.ok(next.melds[0].tiles.some((item) => item.id === joker.id));
  });

  it('Sonny reubica comodín por ficha robada y completa canasta de escalera', () => {
    const redFour = tile('sonny-scenario-red-four', 'red', 4);
    const wildTwo = tile('sonny-scenario-wild-two', 'yellow', 2);
    const run = {
      id: 'sonny-scenario-red-run',
      kind: 'run',
      tiles: [
        tile('sonny-scenario-red-three', 'red', 3),
        wildTwo,
        ...[5, 6, 7, 8].map((value) =>
          tile(`sonny-scenario-red-${value}`, 'red', value)),
      ],
      team: 0,
    };
    const state = computerState({
      hand: [
        tile('sonny-scenario-red-thirteen', 'red', 13),
        tile('sonny-scenario-yellow-eight', 'yellow', 8),
      ],
      melds: [run],
      stock: [
        tile('sonny-scenario-red-one', 'red', 1),
        redFour,
      ],
      mode: 'pairs',
      phase: 'draw',
    });
    const sonnyProfile = AI_PROFILES.find((profile) => profile.id === 'sonny');
    const sonnyState = {
      ...state,
      players: state.players.map((player) => player.id === 2
        ? {
            ...player,
            aiProfileId: 'sonny',
            hand: [
              tile('sonny-scenario-red-thirteen', 'red', 13),
              tile('sonny-scenario-yellow-eight', 'yellow', 8),
            ],
          }
        : player),
      currentPlayer: 2,
    };

    const steps = runComputerTurnSteps(sonnyState, sonnyProfile.preferences, () => 0.99, 2);
    const next = steps.at(-1);
    const completedRun = next.melds.find((meld) => meld.id === run.id);

    assert.ok(steps.some((step) => step.players[2].hand.some((item) => item.id === redFour.id)));
    assert.ok(completedRun);
    assert.ok(completedRun.tiles.some((item) => item.id === redFour.id), completedRun.tiles.map((item) => item.id).join(','));
    assert.ok(completedRun.tiles.some((item) => item.id === wildTwo.id), completedRun.tiles.map((item) => item.id).join(','));
    assert.ok(completedRun.tiles.length >= 7);
  });

  it('reubica comodín tras levantar el pozo y extender la escalera con fichas de pozo y mano', () => {
    const joker = tile('multivac-scenario-joker', null, 0, 'joker');
    const yellowRun = {
      id: 'multivac-scenario-yellow-run',
      kind: 'run',
      tiles: [
        tile('multivac-scenario-yellow-six', 'yellow', 6),
        tile('multivac-scenario-yellow-seven', 'yellow', 7),
        joker,
        tile('multivac-scenario-yellow-nine', 'yellow', 9),
      ],
      team: 1,
    };
    const yellowEight = tile('multivac-scenario-yellow-eight', 'yellow', 8);
    const yellowEleven = tile('multivac-scenario-yellow-eleven', 'yellow', 11);
    const state = computerState({
      hand: [
        tile('multivac-scenario-red-seven', 'red', 7),
        tile('multivac-scenario-red-nine', 'red', 9),
        tile('multivac-scenario-yellow-three', 'yellow', 3),
        yellowEleven,
        tile('multivac-scenario-green-twelve', 'green', 12),
        tile('multivac-scenario-blue-eleven', 'blue', 11),
      ],
      melds: [yellowRun],
      discard: [
        tile('multivac-scenario-green-three', 'green', 3),
        tile('multivac-scenario-green-five', 'green', 5),
        tile('multivac-scenario-yellow-seven-two', 'yellow', 7),
        tile('multivac-scenario-blue-twelve', 'blue', 12),
        yellowEight,
      ],
      stock: [
        tile('multivac-scenario-blue-seven', 'blue', 7),
        tile('multivac-scenario-green-one', 'green', 1),
        tile('multivac-scenario-green-two', 'green', 2),
      ],
      mode: 'pairs',
      phase: 'draw',
    });
    const multivacProfile = AI_PROFILES.find((profile) => profile.id === 'multivac');
    const multivacState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'multivac' } : player),
    };

    const steps = runComputerTurnSteps(multivacState, multivacProfile.preferences, () => 0.99);
    const next = steps.at(-1);
    const run = next.melds.find((meld) => meld.id === yellowRun.id);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(run.tiles.some((item) => item.id === yellowEight.id), `missing 8: ${run.tiles.map((item) => item.id).join(',')}`);
    assert.ok(run.tiles.some((item) => item.id === yellowEleven.id), `missing 11: ${run.tiles.map((item) => item.id).join(',')}`);
    assert.ok(run.tiles.some((item) => item.id === joker.id), `missing joker: ${run.tiles.map((item) => item.id).join(',')}`);
  });

  it('levanta el pozo para completar canasta, bajar juegos y cortar mano', () => {
    const melds = [
      {
        id: 'robotina-scenario-leg-four',
        kind: 'leg',
        tiles: ['red', 'green', 'yellow'].map((color) => tile(`robotina-scenario-four-${color}`, color, 4)),
        team: 1,
      },
      {
        id: 'robotina-scenario-yellow-run',
        kind: 'run',
        tiles: [
          tile('robotina-scenario-yellow-seven', 'yellow', 7),
          tile('robotina-scenario-red-two-wild', 'red', 2),
          ...[9, 10, 11, 12].map((value) => tile(`robotina-scenario-yellow-${value}`, 'yellow', value)),
        ],
        team: 1,
      },
      {
        id: 'robotina-scenario-red-run',
        kind: 'run',
        tiles: [
          tile('robotina-scenario-red-eight', 'red', 8),
          tile('robotina-scenario-yellow-two-wild', 'yellow', 2),
          tile('robotina-scenario-red-ten', 'red', 10),
        ],
        team: 1,
      },
      {
        id: 'robotina-scenario-green-run',
        kind: 'run',
        tiles: [6, 7, 8, 9].map((value) => tile(`robotina-scenario-green-${value}`, 'green', value)),
        team: 1,
      },
      {
        id: 'robotina-scenario-leg-twelve',
        kind: 'leg',
        tiles: [
          tile('robotina-scenario-blue-twelve-one', 'blue', 12),
          tile('robotina-scenario-blue-twelve-two', 'blue', 12),
          tile('robotina-scenario-red-twelve-one', 'red', 12),
          tile('robotina-scenario-red-twelve-two', 'red', 12),
        ],
        team: 1,
      },
    ];
    const state = computerState({
      hand: [
        tile('robotina-scenario-joker', null, 0, 'joker'),
        tile('robotina-scenario-green-one', 'green', 1),
        tile('robotina-scenario-red-two', 'red', 2),
        tile('robotina-scenario-red-thirteen', 'red', 13),
        tile('robotina-scenario-green-thirteen', 'green', 13),
        tile('robotina-scenario-green-three', 'green', 3),
      ],
      melds,
      discard: [
        tile('robotina-scenario-yellow-twelve', 'yellow', 12),
        tile('robotina-scenario-yellow-three', 'yellow', 3),
        tile('robotina-scenario-yellow-eight', 'yellow', 8),
      ],
      stock: [tile('robotina-scenario-stock', 'red', 5)],
      deadTaken: true,
      phase: 'draw',
    });
    const robotinaProfile = AI_PROFILES.find((profile) => profile.id === 'robotina');
    const robotinaState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'robotina' } : player),
    };

    const steps = runComputerTurnSteps(robotinaState, robotinaProfile.preferences, () => 0.99);
    const next = steps.at(-1);

    assert.equal(steps[0].discard.length, 0);
    assert.equal(next.phase, 'round-over');
    assert.equal(next.players[1].hand.length, 0);
    assert.equal(next.discard.length, 1);
    assert.equal(next.melds.find((meld) => meld.id === 'robotina-scenario-yellow-run').tiles.length, 7);
    assert.equal(next.melds.find((meld) => meld.id === 'robotina-scenario-leg-twelve').tiles.length, 5);
    assert.ok(next.melds.some((meld) =>
      meld.team === 1 && meld.kind === 'leg'
        && meld.tiles.some((item) => item.id === 'robotina-scenario-red-thirteen')
        && meld.tiles.some((item) => item.id === 'robotina-scenario-green-thirteen')
        && meld.tiles.some((item) => item.id === 'robotina-scenario-joker')));
    assert.ok(next.melds.some((meld) =>
      meld.team === 1
        && meld.tiles.some((item) => item.id === 'robotina-scenario-red-two')
        && meld.tiles.some((item) => item.id === 'robotina-scenario-green-three')
        && (meld.tiles.some((item) => item.id === 'robotina-scenario-green-one')
          || meld.tiles.some((item) => item.id === 'robotina-scenario-yellow-three'))));
  });

  it('levanta el pozo si puede vaciar el atril y tomar el muerto directo extendiendo juegos existentes', () => {
    const dead = Array.from({ length: 11 }, (_, index) => tile(`robotina-dead-priority-${index}`, 'yellow', index + 3));
    const melds = [
      {
        id: 'robotina-dead-priority-red-canasta',
        kind: 'run',
        tiles: [3, 4, 5, 6, 7, 8, 9, 10].map((value) => tile(`robotina-dead-priority-red-${value}`, 'red', value)),
        team: 1,
      },
      {
        id: 'robotina-dead-priority-green-run',
        kind: 'run',
        tiles: [6, 7, 8, 9].map((value) => tile(`robotina-dead-priority-green-${value}`, 'green', value)),
        team: 1,
      },
      {
        id: 'robotina-dead-priority-blue-run',
        kind: 'run',
        tiles: [8, 9, 10, 11].map((value) => tile(`robotina-dead-priority-blue-${value}`, 'blue', value)),
        team: 1,
      },
      {
        id: 'robotina-dead-priority-six-leg',
        kind: 'leg',
        tiles: ['blue', 'red', 'yellow'].map((color) => tile(`robotina-dead-priority-six-${color}`, color, 6)),
        team: 1,
      },
    ];
    const state = computerState({
      hand: [
        tile('robotina-dead-priority-green-two', 'green', 2),
        tile('robotina-dead-priority-red-two', 'red', 2),
        tile('robotina-dead-priority-yellow-two', 'yellow', 2),
        tile('robotina-dead-priority-blue-four-a', 'blue', 4),
        tile('robotina-dead-priority-yellow-four', 'yellow', 4),
        tile('robotina-dead-priority-blue-four-b', 'blue', 4),
        tile('robotina-dead-priority-blue-thirteen', 'blue', 13),
      ],
      melds,
      discard: [
        tile('robotina-dead-priority-green-five', 'green', 5),
        tile('robotina-dead-priority-blue-six', 'blue', 6),
      ],
      stock: [tile('robotina-dead-priority-stock', 'red', 5)],
      deadPiles: [[], dead],
    });
    const robotinaProfile = AI_PROFILES.find((profile) => profile.id === 'robotina');
    const robotinaState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'robotina' } : player),
    };

    const steps = runComputerTurnSteps(robotinaState, robotinaProfile.preferences, () => 0.99);
    const deadTakenStep = steps.find((step) => step.players[1].deadTaken);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(deadTakenStep);
    assert.equal(deadTakenStep.players[1].hand.length, dead.length);
  });

  it('levanta el pozo para tomar el muerto indirectamente tras descartar la ficha restante', () => {
    const dead = Array.from({ length: 11 }, (_, index) => tile(`robotina-indirect-dead-${index}`, 'yellow', index + 3));
    const melds = [
      {
        id: 'robotina-indirect-red-canasta',
        kind: 'run',
        tiles: [3, 4, 5, 6, 7, 8, 9, 10].map((value) => tile(`robotina-indirect-red-${value}`, 'red', value)),
        team: 1,
      },
      {
        id: 'robotina-indirect-ones',
        kind: 'leg',
        tiles: [
          tile('robotina-indirect-red-one-a', 'red', 1),
          tile('robotina-indirect-green-one-a', 'green', 1),
          tile('robotina-indirect-green-one-b', 'green', 1),
        ],
        team: 0,
      },
      {
        id: 'robotina-indirect-green-run',
        kind: 'run',
        tiles: [9, 10, 11].map((value) => tile(`robotina-indirect-green-${value}`, 'green', value)),
        team: 1,
      },
      {
        id: 'robotina-indirect-opponent-run',
        kind: 'run',
        tiles: [
          tile('robotina-indirect-opponent-red-nine', 'red', 9),
          tile('robotina-indirect-opponent-red-ten', 'red', 10),
          tile('robotina-indirect-opponent-blue-two', 'blue', 2),
          tile('robotina-indirect-opponent-red-twelve', 'red', 12),
        ],
        team: 0,
      },
      {
        id: 'robotina-indirect-opponent-yellow-run',
        kind: 'run',
        tiles: [
          ...[9, 10, 11, 12].map((value) => tile(`robotina-indirect-opponent-yellow-${value}`, 'yellow', value)),
          tile('robotina-indirect-opponent-joker', null, 0, 'joker'),
          tile('robotina-indirect-opponent-yellow-one', 'yellow', 1),
        ],
        team: 0,
      },
      {
        id: 'robotina-indirect-seven-leg',
        kind: 'leg',
        tiles: ['blue', 'green', 'yellow'].map((color) => tile(`robotina-indirect-seven-${color}`, color, 7)),
        team: 1,
      },
      {
        id: 'robotina-indirect-opponent-one-leg',
        kind: 'leg',
        tiles: [
          tile('robotina-indirect-opponent-red-one-b', 'red', 1),
          tile('robotina-indirect-opponent-yellow-one-b', 'yellow', 1),
          tile('robotina-indirect-opponent-joker-two', null, 0, 'joker'),
        ],
        team: 0,
      },
      {
        id: 'robotina-indirect-blue-run',
        kind: 'run',
        tiles: [8, 9, 10, 11].map((value) => tile(`robotina-indirect-blue-${value}`, 'blue', value)),
        team: 1,
      },
      {
        id: 'robotina-indirect-yellow-run',
        kind: 'run',
        tiles: [9, 10, 11].map((value) => tile(`robotina-indirect-yellow-${value}`, 'yellow', value)),
        team: 1,
      },
      {
        id: 'robotina-indirect-three-leg',
        kind: 'leg',
        tiles: [
          tile('robotina-indirect-yellow-three-a', 'yellow', 3),
          tile('robotina-indirect-blue-three', 'blue', 3),
          tile('robotina-indirect-yellow-three-b', 'yellow', 3),
        ],
        team: 1,
      },
      {
        id: 'robotina-indirect-six-leg',
        kind: 'leg',
        tiles: ['yellow', 'red', 'blue'].map((color) => tile(`robotina-indirect-six-${color}`, color, 6)),
        team: 1,
      },
    ];
    const opponentHand = Array.from({ length: 9 }, (_, index) => tile(`robotina-indirect-opponent-hand-${index}`, 'green', index + 2));
    const state = computerState({
      hand: [
        tile('robotina-indirect-green-two', 'green', 2),
        tile('robotina-indirect-red-two', 'red', 2),
        tile('robotina-indirect-yellow-two', 'yellow', 2),
        tile('robotina-indirect-blue-four-a', 'blue', 4),
        tile('robotina-indirect-yellow-four', 'yellow', 4),
        tile('robotina-indirect-blue-four-b', 'blue', 4),
        tile('robotina-indirect-blue-thirteen', 'blue', 13),
      ],
      melds,
      discard: [
        tile('robotina-indirect-green-five', 'green', 5),
        tile('robotina-indirect-blue-six', 'blue', 6),
      ],
      stock: [tile('robotina-indirect-stock', 'red', 5)],
      deadPiles: [[], dead],
      opponentHand,
      opponentDeadTaken: true,
    });
    const robotinaProfile = AI_PROFILES.find((profile) => profile.id === 'robotina');
    const robotinaState = {
      ...state,
      players: state.players.map((player) => player.id === 1 ? { ...player, aiProfileId: 'robotina' } : player),
    };

    const steps = runComputerTurnSteps(robotinaState, robotinaProfile.preferences, () => 0.99);
    const deadTakenStep = steps.find((step) => step.players[1].deadTaken);

    assert.equal(steps[0].discard.length, 0);
    assert.ok(deadTakenStep);
    assert.equal(deadTakenStep.players[1].indirectDead, true);
    assert.equal(deadTakenStep.discard.at(-1).id, 'robotina-indirect-green-five');
    assert.equal(deadTakenStep.players[1].hand.length, dead.length);
    const blueRun = deadTakenStep.melds.find((meld) => meld.id === 'robotina-indirect-blue-run');
    const redCanasta = deadTakenStep.melds.find((meld) => meld.id === 'robotina-indirect-red-canasta');
    assert.ok(blueRun.tiles.some((item) => item.value === 2));
    assert.equal(redCanasta.tiles.length, 9);
    assert.ok(deadTakenStep.melds
      .filter((meld) => meld.team === 1 && meld.id !== redCanasta.id)
      .flatMap((meld) => meld.tiles)
      .filter((item) => item.value === 2).length >= 2);
  });
});
