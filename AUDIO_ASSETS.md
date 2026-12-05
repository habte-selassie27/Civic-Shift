# CIVIC SHIFT — audio assets

All audio assets are bundled under `public/audio/`. The runtime registry is `AUDIO_ASSETS` in `src/shared/audio.ts`; playback and lazy decoding live in `src/client/useAudio.ts`. The original synthesized/TTS pipeline remains as a fallback if a file fails to load.

## What is included

- `audio/ambient/<incident-id>.ogg` — **70 distinct ambient beds**, one per incident.
- `audio/sfx/<effect-kind>.ogg` — **23 reusable recorded effect assets**.
- `audio/voice/incidents/<incident-id>.mp3` — **70 incident announcements**, one per incident. Each one is the full incident: name, district, what is happening and what is needed.
- `audio/voice/generic/<phase>.mp3` — **8 shared step lines**, one per step (dispatch, arrival, work, containment, resolution, …). They name no incident, place or severity, so they fit every incident.

Total bundled size is about **11 MB**.

## Sources and licences

### Ambient and effect source clips

Source clips were downloaded from Wikimedia Commons and transformed with `ffmpeg` (trim, pitch/speed, filtering, mixing) into the final per-incident beds and effect assets. Source files were listed as **Public domain / CC0** on Commons at download time.

| Source | Commons file | Licence shown |
| --- | --- | --- |
| `fire.ogg` | `Bones breaking wood fire ice crackling.ogg` | Public domain (stephan) |
| `water.ogg` | `Boiling water being poured into a mug for tea.ogg` | Public domain |
| `rain.ogg` | `Rain and thunder.ogg` | Public domain |
| `siren.ogg` | `Siren.ogg` | Public domain |
| `explosion.ogg` | `Explosion 10.ogg` | Public domain |
| `crowd.ogg` | `Group discussion 1.ogg` | Public domain |
| `alarm.ogg` | `NFPA Fire Alarm.ogg` | Public domain |

The generated files are original transformations of those clips; no arbitrary music or unlicensed commercial samples were used.

### Voice recordings

All 78 voice files are recorded with the CMU Flite voice `slt` built into `ffmpeg`, which is free for commercial use. The text comes from `incidentAnnouncementFor()` and `GENERIC_VOICE_LINES` in `src/shared/audio.ts`.

To re-record everything (for example after changing an incident description):

```sh
npx tsx tools/voice-manifest.ts --generate
```

To use a different voice (a voice actor or a licensed TTS service), record the text in `tools/voice-manifest/manifest.csv` and save each file under the same name. No code changes are needed.

## Playback behaviour

- Files are decoded lazily on first use and cached per URL.
- On resolution/failure, all active incident audio is stopped.
- The selected incident is mixed louder; distant incidents are quieter.
- **Which voice plays** (`voiceClipFor` in `src/shared/audio.ts`): when an incident appears, its own full announcement plays. Every later step plays the shared line for that step. Severity and grid square change during play, so they are never recorded; the caption shows them live.
- **One voice at a time** (`src/client/voiceQueue.ts`): lines queue like a dispatch radio, urgent phases first (failure, escalation, resolution, arrival), one unspoken line per incident, stale routine lines dropped.
- Captions always show the live line (name, district, grid, severity) when it goes on air, even when the voice is muted or a recording is missing.
- List every voice line and see which are missing with `npx tsx tools/voice-manifest.ts`.
- Independent channel controls: ambient, effects, voice, music.
