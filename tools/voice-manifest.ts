/**
 * Dispatcher voice: list every line, and optionally record it.
 *
 *   npx tsx tools/voice-manifest.ts              write the manifest only
 *   npx tsx tools/voice-manifest.ts --generate   also record every clip
 *
 * Two sets, matching how the game picks a voice (voiceClipFor in audio.ts):
 * - incident: one full announcement per incident (name, district, what is
 *   happening, what is needed), played when it appears. The 70 library
 *   incidents.
 * - generic: one shared line per lifecycle step (dispatch, arrival, …).
 *
 * --generate records with ffmpeg's built-in Flite voice (CMU, free for
 * commercial use). To use another voice, record the same text to the same
 * file names; the game needs no code change.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  ANNOUNCED_INCIDENTS,
  GENERIC_VOICE_LINES,
  incidentAnnouncementFor,
  type IncidentAudioPhase,
} from '../src/shared/audio';

const PHASES: readonly IncidentAudioPhase[] = [
  'activation', 'escalation', 'dispatch', 'arrival', 'work', 'containment', 'resolution', 'failure',
];
/** Flite voice used for every clip, so the whole game has one dispatcher. */
const FLITE_VOICE = 'slt';

const VOICE_DIR = resolve('public/audio/voice');
const OUT_DIR = resolve('tools/voice-manifest');
const generate = process.argv.includes('--generate');

const rows = [
  ...ANNOUNCED_INCIDENTS.map((incident) => ({
    file: `incidents/${incident.id}.mp3`,
    set: 'incident' as const,
    incident_id: incident.id,
    phase: 'activation',
    text: incidentAnnouncementFor(incident),
  })),
  ...PHASES.map((phase) => ({
    file: `generic/${phase}.mp3`,
    set: 'generic' as const,
    incident_id: '',
    phase,
    text: GENERIC_VOICE_LINES[phase],
  })),
];

if (generate) {
  const work = mkdtempSync(join(tmpdir(), 'civic-voice-'));
  try {
    rows.forEach((row, index) => {
      const target = join(VOICE_DIR, row.file);
      mkdirSync(dirname(target), { recursive: true });
      // Text goes through a file so punctuation never needs filter escaping.
      const textFile = join(work, `${index}.txt`);
      writeFileSync(textFile, row.text);
      execFileSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', `flite=textfile=${textFile}:voice=${FLITE_VOICE}`,
        '-ar', '44100', '-ac', '1', '-b:a', '64k', target,
      ]);
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const withStatus = rows.map((row) => ({ ...row, exists: existsSync(join(VOICE_DIR, row.file)) }));
const columns = ['file', 'set', 'incident_id', 'phase', 'text', 'exists'] as const;
const csvCell = (value: string | boolean): string => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'manifest.json'), `${JSON.stringify(withStatus, null, 2)}\n`);
writeFileSync(
  join(OUT_DIR, 'manifest.csv'),
  `${[columns.join(','), ...withStatus.map((row) => columns.map((column) => csvCell(row[column])).join(','))].join('\n')}\n`,
);

const incidents = withStatus.filter((row) => row.set === 'incident');
const generic = withStatus.filter((row) => row.set === 'generic');
console.log(`${generate ? 'Recorded and listed' : 'Listed'} ${withStatus.length} clips in ${OUT_DIR}`);
console.log(`  incident announcements: ${incidents.length}, missing ${incidents.filter((row) => !row.exists).length}`);
console.log(`  shared step lines: ${generic.length}, missing ${generic.filter((row) => !row.exists).length}`);
