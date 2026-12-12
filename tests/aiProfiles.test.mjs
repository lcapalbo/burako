import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AI_PROFILES, normalizeAiPlayer, normalizeAiPlayers, selectRandomAiProfile, selectUniqueAiProfiles } from '../.test-build/aiProfiles.js';

describe('perfiles de IA', () => {
  it('selecciona perfiles de manera determinista y sin repetirlos', () => {
    const selected = selectUniqueAiProfiles(3, () => 0);
    const opponents = selectUniqueAiProfiles(2, () => 0, ['hal-9000']);

    assert.deepEqual(selected.map((profile) => profile.id), ['bender', 'daneel-olivaw', 'data']);
    assert.equal(new Set(selected.map((profile) => profile.id)).size, selected.length);
    assert.ok(opponents.every((profile) => profile.id !== 'hal-9000'));
    assert.equal(selectRandomAiProfile(() => 0.99).id, AI_PROFILES.at(-1).id);
  });

  it('rechaza una cantidad de perfiles mayor que el catálogo', () => {
    assert.throws(() => selectUniqueAiProfiles(AI_PROFILES.length + 1), /cantidad de perfiles/);
  });

  it('define probabilidades de reserva de comodines por modalidad en cada perfil', () => {
    const alwaysReserve = ['data', 'daneel-olivaw', 'marvin'];

    for (const profile of AI_PROFILES) {
      const { reserveUnneededRunWildProbability: individual, reserveUnneededRunWildProbabilityForPairs: pairs } = profile.preferences;
      if (alwaysReserve.includes(profile.id)) {
        assert.equal(individual, 1, profile.id);
        assert.equal(pairs, 1, profile.id);
      } else {
        assert.ok(individual >= 0.6 && individual <= 0.9, `${profile.id}: individual=${individual}`);
        assert.ok(pairs >= 0.6 && pairs <= 0.9, `${profile.id}: pairs=${pairs}`);
      }
    }
  });

  it('normaliza jugadores guardados sin perfil y conserva el perfil ya asignado', () => {
    const fallbackProfile = selectRandomAiProfile(() => 0.5);
    const legacyPlayer = normalizeAiPlayer({ name: 'La computadora' }, () => 0.5);
    const savedPlayer = normalizeAiPlayer({ name: 'Nombre anterior', aiProfileId: 'hal-9000' });

    assert.equal(legacyPlayer.aiProfileId, fallbackProfile.id);
    assert.equal(legacyPlayer.name, fallbackProfile.name);
    assert.equal(savedPlayer.aiProfileId, 'hal-9000');
    assert.equal(savedPlayer.name, 'HAL 9000');
  });

  it('normaliza perfiles guardados para que no se repitan dentro de la partida', () => {
    const players = normalizeAiPlayers([
      { name: 'Vos', aiProfileId: null },
      { name: 'HAL anterior', aiProfileId: 'hal-9000' },
      { name: 'HAL duplicado', aiProfileId: 'hal-9000' },
      { name: 'IA vieja' },
    ], () => 0);

    assert.equal(players[0].aiProfileId, null);
    assert.equal(players[1].aiProfileId, 'hal-9000');
    assert.equal(new Set(players.slice(1).map((player) => player.aiProfileId)).size, 3);
    assert.equal(players[1].name, 'HAL 9000');
  });
});
