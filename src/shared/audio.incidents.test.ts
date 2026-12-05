import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { INCIDENT_VISUAL_SPECS } from './world/incidentVisuals';
import { DISTRICT_LABELS } from './constants';
import {
  ANNOUNCED_INCIDENTS,
  GENERIC_VOICE_LINES,
  incidentAnnouncementFor,
  INCIDENT_AUDIO,
  audioProfileFor,
  voiceClipFor,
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
    // One full announcement per incident, one shared line per step; no per-phase incident files.
    expect(readdirSync(resolve(root, 'voice')).filter((file) => file.endsWith('.mp3'))).toHaveLength(0);
    expect(readdirSync(resolve(root, 'voice/incidents')).filter((file) => file.endsWith('.mp3'))).toHaveLength(ANNOUNCED_INCIDENTS.length);
    expect(readdirSync(resolve(root, 'voice/generic')).filter((file) => file.endsWith('.mp3'))).toHaveLength(PHASES.length);
  });

  it('provides a safe fallback for unknown incident IDs', () => {
    const fallback = audioProfileFor('unknown-future-incident');
    expect(fallback.effects.length).toBeGreaterThan(0);
    expect(voiceLineFor('unknown-future-incident', 'activation', {
      title: 'Unknown', district: 'Civic', tile: { x: 0, y: 0 }, severity: 'low',
    })).toContain('Unknown');
  });
});

describe('incident voices', () => {
  const contextOf = (incident: { title: string; district: string; tile: { x: number; y: number }; severity: string }) => ({
    title: incident.title,
    district: DISTRICT_LABELS[incident.district as keyof typeof DISTRICT_LABELS] ?? incident.district,
    tile: incident.tile,
    severity: incident.severity,
  });
  const voiceRoot = resolve(process.cwd(), 'public/audio/voice');

  it('announces each of the 70 incidents with its own full recorded description', () => {
    expect(INCIDENT_VISUAL_SPECS).toHaveLength(70);
    expect(ANNOUNCED_INCIDENTS).toHaveLength(70);
    for (const incident of ANNOUNCED_INCIDENTS) {
      const clip = voiceClipFor(incident.id, 'activation', contextOf({ ...incident, tile: { x: 0, y: 0 }, severity: 'high' }));
      expect(clip.kind, incident.id).toBe('incident');
      expect(clip.path).toBe(`/audio/voice/incidents/${incident.id}.mp3`);
      expect(existsSync(resolve(voiceRoot, `incidents/${incident.id}.mp3`)), incident.id).toBe(true);
      // A full representation: the name, what is happening and what is needed.
      expect(clip.spoken).toContain(incident.title);
      expect(clip.spoken).toContain(incident.summary.trim());
      expect(clip.spoken).toContain(incident.description.trim());
      // Severity changes during play, so it is never baked into a recording.
      expect(clip.spoken).not.toMatch(/Severity/);
      expect(clip.caption).toBe(clip.spoken);
    }
    const announcements = new Set(ANNOUNCED_INCIDENTS.map((incident) => incidentAnnouncementFor(incident)));
    expect(announcements.size).toBe(ANNOUNCED_INCIDENTS.length);
  });

  it('uses one shared recorded line for every later step, with live details in the caption', () => {
    const spec = INCIDENT_VISUAL_SPECS[0]!;
    for (const phase of PHASES.filter((item) => item !== 'activation')) {
      const clip = voiceClipFor(spec.id, phase, contextOf(spec));
      expect(clip.kind).toBe('generic');
      expect(clip.spoken).toBe(GENERIC_VOICE_LINES[phase]);
      expect(existsSync(resolve(voiceRoot, `generic/${phase}.mp3`)), phase).toBe(true);
      expect(clip.caption).toContain(spec.title);
    }
  });

  it('has a shared line for every step that names no incident, place or severity', () => {
    for (const phase of PHASES) {
      const line = GENERIC_VOICE_LINES[phase];
      expect(line.length).toBeGreaterThan(20);
      expect(line).not.toMatch(/grid|Severity|district/i);
    }
  });

  it('falls back to the shared line for an unknown incident', () => {
    const clip = voiceClipFor('unknown-future-incident', 'activation', {
      title: 'Unknown', district: 'Civic', tile: { x: 0, y: 0 }, severity: 'low',
    });
    expect(clip.kind).toBe('generic');
    expect(clip.path).toBe('/audio/voice/generic/activation.mp3');
  });
});
