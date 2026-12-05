import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { INCIDENT_VISUAL_SPECS } from './world/incidentVisuals';
import {
  INCIDENT_AUDIO,
  audioProfileFor,
  voiceLineFor,
  type IncidentAudioPhase,
} from './audio';

const PHASES: readonly IncidentAudioPhase[] = [
  'activation', 'escalation', 'dispatch', 'arrival', 'work', 'containment', 'resolution', 'failure',
];

describe('incident-specific audio registry', () => {
  it('covers all 70 incidents with unique, non-empty sound recipes', () => {
    for (const spec of INCIDENT_VISUAL_SPECS) {
      const profile = INCIDENT_AUDIO[spec.id];
      expect(profile, `missing audio profile for ${spec.id}`).toBeDefined();
      expect(profile!.id).toBe(spec.id);
      expect(profile!.effects.length).toBeGreaterThan(0);
      expect(profile!.hazard.length).toBeGreaterThan(8);
    }
    const signatures = INCIDENT_VISUAL_SPECS.map((spec) => {
      const profile = audioProfileFor(spec.id);
      return `${profile.effects.map((item) => `${item.kind}:${item.gain}`).join('|')}:${profile.hazard}`;
    });
    expect(new Set(signatures).size).toBe(70);
  });

  it('creates unique dispatcher voice lines with name, location and severity', () => {
    const lines = new Set<string>();
    for (const spec of INCIDENT_VISUAL_SPECS) {
      const context = {
        title: spec.title,
        district: 'Riverside',
        tile: spec.tile,
        severity: spec.severity,
      };
      for (const phase of PHASES) {
        const line = voiceLineFor(spec.id, phase, context);
        expect(line).toContain(spec.title);
        expect(line).toContain(`grid ${spec.tile.x},${spec.tile.y}`);
        expect(line).toContain(spec.severity);
        lines.add(line);
      }
    }
    expect(lines.size).toBe(70 * PHASES.length);
  });

  it('ships every recorded ambient, effect and voice asset', () => {
    const root = resolve(process.cwd(), 'public/audio');
    expect(existsSync(root)).toBe(true);
    expect(readdirSync(resolve(root, 'ambient')).filter((file) => file.endsWith('.ogg'))).toHaveLength(70);
    expect(readdirSync(resolve(root, 'sfx')).filter((file) => file.endsWith('.ogg'))).toHaveLength(23);
    expect(readdirSync(resolve(root, 'voice')).filter((file) => file.endsWith('.mp3'))).toHaveLength(560);
  });

  it('provides a safe fallback for unknown incident IDs', () => {
    const fallback = audioProfileFor('unknown-future-incident');
    expect(fallback.effects.length).toBeGreaterThan(0);
    expect(voiceLineFor('unknown-future-incident', 'activation', {
      title: 'Unknown', district: 'Civic', tile: { x: 0, y: 0 }, severity: 'low',
    })).toContain('Unknown');
  });
});
