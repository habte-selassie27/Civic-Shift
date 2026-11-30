import { describe, expect, it } from 'vitest';
import { CITY, buildingAt } from '../city';
import {
  INCIDENT_PRESETS,
  INCIDENT_VISUAL_SPECS,
  visualForIncident,
  visualSpecByNumber,
} from './incidentVisuals';
import type { ViewIncident } from '../api';

const asIncident = (spec: (typeof INCIDENT_VISUAL_SPECS)[number]): ViewIncident => ({
  id: spec.id,
  title: spec.title,
  summary: spec.summary,
  description: spec.description,
  severity: spec.severity,
  category: spec.category,
  district: spec.district,
  tile: spec.tile,
  resource: spec.resource,
  demand: spec.demand,
  partialThreshold: spec.partialThreshold,
  consequence: spec.consequence,
  accessibleLabel: spec.title,
  requires: null,
  committed: 0,
  landedCapacity: 0,
  enRouteCapacity: 0,
  remainingCapacity: spec.demand,
});

describe('shared incident visual model', () => {
  it('defines all seventy distinct, ordered visual specs', () => {
    expect(INCIDENT_VISUAL_SPECS.map((spec) => spec.number)).toEqual(Array.from({ length: 70 }, (_, index) => index + 1));
    expect(new Set(INCIDENT_VISUAL_SPECS.map((spec) => spec.id)).size).toBe(70);
    expect(new Set(INCIDENT_VISUAL_SPECS.map((spec) => spec.kind)).size).toBe(70);
  });

  it('anchors building incidents on real city buildings', () => {
    for (const spec of INCIDENT_VISUAL_SPECS) {
      const building = buildingAt(spec.tile.x, spec.tile.y);
      if (['basement-flooding', 'reservoir-overflow', 'tunnel-seepage', 'warehouse-fire', 'apartment-fire', 'factory-chimney-fire'].includes(spec.kind)) {
        expect(building).toBeDefined();
      }
    }
    expect(buildingAt(13, 2)?.kind).toBe('apartment');
    expect(buildingAt(17, 1)?.kind).toBe('warehouse');
    expect(buildingAt(18, 1)?.kind).toBe('factory');
    expect(buildingAt(2, 14)?.kind).toBe('reservoir');
    expect(buildingAt(6, 18)?.kind).toBe('rail_station');
    expect(buildingAt(13, 9)?.kind).toBe('market');
    expect(buildingAt(18, 9)?.kind).toBe('hospital');
    expect(buildingAt(17, 9)?.kind).toBe('clinic');
    expect(buildingAt(15, 3)?.kind).toBe('school');
    expect(CITY.tiles.find((tile) => tile.x === 6 && tile.y === 1)?.terrain).toBe('park');
  });

  it('resolves each preview incident to its own renderer-independent kind', () => {
    for (const spec of INCIDENT_VISUAL_SPECS) {
      const visual = visualForIncident(asIncident(spec));
      expect(visual.kind).toBe(spec.kind);
      expect(visual.spec).toEqual(spec);
      expect(visual.tile).toEqual(spec.tile);
    }
    expect(visualSpecByNumber(71)).toBeNull();
  });

  it('gives every incident 31–70 a reusable preset recipe', () => {
    for (const spec of INCIDENT_VISUAL_SPECS.filter((item) => item.number >= 31)) {
      expect(INCIDENT_PRESETS[spec.kind]).toBeDefined();
      expect(INCIDENT_PRESETS[spec.kind]?.effects.length).toBeGreaterThan(0);
    }
  });

  it('maps matching scenario incidents to the same visual profiles', () => {
    const spec = visualSpecByNumber(10)!;
    const alias: ViewIncident = { ...asIncident(spec), id: 'factory-blaze', title: 'Industrial Blaze' };
    expect(visualForIncident(alias).kind).toBe('factory-chimney-fire');
  });

  it('falls back to a category visual family for unknown incidents', () => {
    const spec = visualSpecByNumber(1)!;
    const unknown: ViewIncident = { ...asIncident(spec), id: 'future-incident', title: 'Future Incident', category: 'power' };
    expect(visualForIncident(unknown).kind).toBe('power');
    expect(visualForIncident(unknown).spec).toBeNull();
  });
});
