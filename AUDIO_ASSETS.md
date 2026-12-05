# CIVIC SHIFT — audio assets

All audio assets are bundled under `public/audio/`. The runtime registry is `AUDIO_ASSETS` in `src/shared/audio.ts`; playback and lazy decoding live in `src/client/useAudio.ts`. The original synthesized/TTS pipeline remains as a fallback if a file fails to load.

## What is included

- `audio/ambient/<incident-id>.ogg` — **70 distinct ambient beds**, one per incident.
- `audio/sfx/<effect-kind>.ogg` — **23 reusable recorded effect assets**.
- `audio/voice/<incident-id>-<phase>.mp3` — **560 recorded voice lines**: 70 incidents × 8 lifecycle phases.

Total bundled size is about **8.8 MB**.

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

The 560 voice files were generated from the exact dispatcher scripts in `voiceLineFor()` using Google Translate's TTS endpoint during asset preparation. They are real spoken MP3 recordings, not beeps, and each line contains the incident name, district, grid coordinates, severity, hazard and phase instruction.

**Licence caveat:** Google Translate TTS is an unofficial endpoint and is not a licensed commercial voice-over service. These files are suitable for this hackathon prototype. For a public commercial release, replace them with voice files from a licensed TTS provider and drop them into the same `public/audio/voice/` paths — no code changes are needed.

## Playback behaviour

- Files are decoded lazily on first use and cached per URL.
- On resolution/failure, all active incident audio is stopped.
- The selected incident is mixed louder; distant incidents are quieter.
- Captions always mirror the spoken line, even when TTS/voice files are unavailable.
- Independent channel controls: ambient, effects, voice, music.
