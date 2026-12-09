import { describe, expect, it } from 'vitest';
import { challengeIncidents, dailyChallengeFor } from '../../shared/daily';
import type { ViewIncident } from '../../shared/api';
import { tileToScreen } from '../../shared/iso';
import { layoutIncidentLabels } from './IncidentVisuals2D';

const viewIncidents = (cycleId: string): ViewIncident[] =>
  challengeIncidents(dailyChallengeFor(cycleId)).map((incident) => ({
    ...incident,
    requires: incident.requires ?? null,
    committed: 0,
    landedCapacity: 0,
    enRouteCapacity: 0,
    remainingCapacity: incident.demand,
  }));

describe('2D incident label layout', () => {
  it('keeps every label pill clear of the others', () => {
    for (const day of ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']) {
      const incidents = viewIncidents(day);
      const lifts = layoutIncidentLabels(incidents);
      const rects = incidents.map((incident) => {
        const p = tileToScreen(incident.tile.x, incident.tile.y);
        const half = 8 + Math.min(22, incident.title.length) * 2.15;
        return { x: p.x, y: p.y - 46 - (lifts.get(incident.id) ?? 0), half };
      });
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i]!;
          const b = rects[j]!;
          const overlap = Math.abs(a.x - b.x) < a.half + b.half && Math.abs(a.y - b.y) < 15;
          expect(overlap, `${incidents[i]!.id} / ${incidents[j]!.id} on ${day}`).toBe(false);
        }
      }
    }
  });
});
