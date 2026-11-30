import { describe, expect, it } from 'vitest';
import {
  effectiveBlockedRoadKeys,
  environmentAt,
  floodedRoadKeysAt,
  timeOfDayAt,
  townEnvironmentAt,
  waterLevelAt,
  waterStageFor,
  type EnvironmentInput,
} from './environment';
import { createTown } from '../engine';
import { CITY } from '../city';
import { CITY_GRAPH, findPath, nodeById } from './road-graph';

const NOW = Date.parse('2026-11-27T12:00:00.000Z');

const input = (overrides: Partial<EnvironmentInput> = {}): EnvironmentInput => ({
  weather: 'clear',
  nowMs: NOW,
  openedAt: new Date(NOW).toISOString(),
  incidents: [],
  missions: [],
  ...overrides,
});

describe('living environment simulation', () => {
  it('keeps a clear day at normal river level with no flooding', () => {
    const env = environmentAt(input());
    expect(env.waterLevel).toBeLessThan(30);
    expect(env.waterStage).toBe('normal');
    expect(env.floodedRoadKeys).toEqual([]);
    expect(env.timeOfDay).toBe('day');
  });

  it('raises water level over a rainy shift and further in a storm', () => {
    const start = waterLevelAt(input({ weather: 'rain' }));
    const later = waterLevelAt(input({ weather: 'rain', nowMs: NOW + 60 * 60_000 }));
    const storm = waterLevelAt(input({ weather: 'storm', nowMs: NOW + 60 * 60_000 }));
    expect(later).toBeGreaterThan(start);
    expect(storm).toBeGreaterThan(later);
  });

  it('increases pressure for unresolved floods and reduces it after community work', () => {
    const incidents = [{
      id: 'flood-1',
      category: 'flood',
      severity: 'critical' as const,
      committed: 0,
      demand: 8,
    }];
    const untouched = waterLevelAt(input({ weather: 'storm', incidents }));
    const mitigated = waterLevelAt(input({
      weather: 'storm',
      incidents,
      missions: [{ incidentId: 'flood-1', workUnits: 6, repairUnits: 2, completed: true }],
      evacuated: 12,
    }));
    expect(untouched).toBeGreaterThan(mitigated);
    expect(mitigated).toBeLessThan(60);
  });

  it('maps water levels to every stage in order', () => {
    expect(waterStageFor(10)).toBe('normal');
    expect(waterStageFor(35)).toBe('elevated');
    expect(waterStageFor(60)).toBe('high');
    expect(waterStageFor(75)).toBe('flooding');
    expect(waterStageFor(95)).toBe('critical');
  });

  it('floods low-lying roads but keeps bridges and incident access clear', () => {
    const keys = floodedRoadKeysAt(90, [{ category: 'flood', severity: 'critical', committed: 0, demand: 4, tile: { x: 1, y: 10 } }]);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys).not.toContain('1,10');
    expect(keys).not.toContain('1,4');
    expect(keys).not.toContain('1,16');
    for (const key of keys) {
      const [x, y] = key.split(',').map(Number);
      const tile = CITY.tiles.find((candidate) => candidate.x === x && candidate.y === y);
      expect(tile?.terrain).toBe('road');
      expect(x).toBeLessThanOrEqual(6);
    }
  });

  it('is deterministic and derives from persisted town state', () => {
    const envA = environmentAt(input({ weather: 'storm', nowMs: NOW + 30 * 60_000 }));
    const envB = environmentAt(input({ weather: 'storm', nowMs: NOW + 30 * 60_000 }));
    expect(envA).toEqual(envB);

    const snapshot = createTown('r/environment', new Date(NOW)).town;
    const townEnv = townEnvironmentAt(snapshot, NOW);
    expect(townEnv.waterLevel).toBeGreaterThanOrEqual(5);
    expect(townEnv.waterLevel).toBeLessThanOrEqual(100);
  });

  it('feeds floodwater into the same router used by emergency units', () => {
    const town = createTown('r/flood-route', new Date(NOW)).town;
    town.cycle.scenarioId = 'wind-and-wires'; // storm weather
    town.extraIncidents.push({
      id: 'storm-surge',
      title: 'Storm surge',
      summary: 'River overtops the low road.',
      description: 'Floodwater blocks low-lying streets.',
      severity: 'critical',
      category: 'flood',
      district: 'riverside',
      tile: { x: 1, y: 3 },
      resource: 'team',
      demand: 6,
      partialThreshold: 3,
      consequence: 'Water recedes as crews mitigate.',
      accessibleLabel: 'Storm surge',
    });
    const blocked = effectiveBlockedRoadKeys(town, NOW + 60 * 60_000);
    expect(blocked.size).toBeGreaterThan(0);
    for (const key of blocked) {
      const [x, y] = key.split(',').map(Number);
      const node = CITY_GRAPH.nodes.find((candidate) => candidate.x === x && candidate.y === y);
      expect(node?.kind).not.toBe('bridge');
    }
    // A* still finds a connected route that never traverses a flooded tile.
    const from = CITY_GRAPH.nodes.find((node) => node.x === 8 && node.y === 12);
    const to = CITY_GRAPH.nodes.find((node) => node.x === 3 && node.y === 5);
    if (!from || !to) throw new Error('fixture road nodes missing');
    const path = findPath(CITY_GRAPH, from.id, to.id, blocked);
    expect(path.ok).toBe(true);
    if (path.ok) {
      expect(path.nodeIds.some((id) => {
        const node = nodeById(CITY_GRAPH, id);
        return node ? blocked.has(node.roadKey) : false;
      })).toBe(false);
    }
  });

  it('classifies time of day', () => {
    expect(timeOfDayAt(3)).toBe('night');
    expect(timeOfDayAt(6)).toBe('morning');
    expect(timeOfDayAt(12)).toBe('day');
    expect(timeOfDayAt(18)).toBe('evening');
    expect(timeOfDayAt(23)).toBe('night');
  });
});
