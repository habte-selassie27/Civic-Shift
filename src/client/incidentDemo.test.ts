import { describe, expect, it } from 'vitest';
import type { GameView, ViewIncident } from '../shared/api';
import { buildIncidentDemo, incidentsForDisplay, pinnedIncidentFor, unfixedIncidents } from './incidentDemo';

const incident = (id: string): ViewIncident => ({
  id,
  title: id,
  summary: '',
  description: '',
  severity: 'moderate',
  category: 'flood',
  district: 'riverside',
  tile: { x: 4, y: 4 },
  resource: 'team',
  demand: 3,
  partialThreshold: 2,
  consequence: '',
  accessibleLabel: id,
  requires: null,
  committed: 0,
  landedCapacity: 0,
  enRouteCapacity: 0,
  remainingCapacity: 3,
});

const view = (incidents: readonly ViewIncident[], unlimitedActions: boolean): GameView => ({
  incidents,
  unlimitedActions,
  cycleId: '2026-12-05',
  environment: {
    weather: 'clear', hour: 12, timeOfDay: 'day', waterLevel: 20,
    waterStage: 'normal', floodedRoadKeys: [], rainIntensity: 0,
    wind: 0, windDirection: 1, visibility: 1, flowDirection: 1,
  },
  roadStates: {},
} as unknown as GameView);

describe('QA pinned preview incidents', () => {
  it('only pins previews on QA installs', () => {
    expect(pinnedIncidentFor(null, 1, true)).toBeNull();
    expect(pinnedIncidentFor(view([], false), 1, false)).toBeNull();
    const pinned = pinnedIncidentFor(view([], true), 1, true);
    expect(pinned?.id).toBe('riverside-flood');
    expect(pinned?.tile).toEqual({ x: 1, y: 3 });
  });

  it('keeps the last previewed incident on the live map after exiting preview', () => {
    const live = view([incident('storm-drain-blockage')], true);
    const pinned = pinnedIncidentFor(live, 1, true);
    const displayed = incidentsForDisplay(live, null, pinned);
    expect(displayed.map((item) => item.id)).toEqual([
      'storm-drain-blockage',
      'riverside-flood',
    ]);
  });

  it('never duplicates an incident already in today’s shift', () => {
    const live = view([incident('riverside-flood')], true);
    const pinned = pinnedIncidentFor(live, 1, true);
    expect(incidentsForDisplay(live, null, pinned)).toBe(live.incidents);
  });

  it('leaves production views untouched', () => {
    const live = view([incident('storm-drain-blockage')], false);
    expect(incidentsForDisplay(live, null, null)).toBe(live.incidents);
  });

  it('still shows exactly one incident while previewing', () => {
    const live = view([incident('storm-drain-blockage')], true);
    const demo = buildIncidentDemo(live, 1);
    const pinned = pinnedIncidentFor(live, 1, true);
    expect(incidentsForDisplay(live, demo, pinned).map((item) => item.id)).toEqual([
      'riverside-flood',
    ]);
  });
});

describe('fixed incidents on the map', () => {
  it('removes incidents whose mission is complete and keeps the rest', () => {
    const list = [incident('a'), incident('b'), incident('c')];
    const game = {
      ...view(list, true),
      missions: [
        { incidentId: 'a', completed: true },
        { incidentId: 'b', completed: false },
      ],
    } as unknown as GameView;
    expect(unfixedIncidents(game, list).map((item) => item.id)).toEqual(['b', 'c']);
  });
});
