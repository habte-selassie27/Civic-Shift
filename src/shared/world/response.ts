/**
 * Derived response choreography.
 *
 * The server owns mission state; this module turns it into a small deterministic
 * scene description that both renderers interpolate. No consequential state is
 * created here — it is purely a visual projection of authoritative progress.
 */

import type { Mission } from '../types';

export type ResponsePhase =
  | 'idle'
  | 'inspect'
  | 'enroute'
  | 'staged'
  | 'clearing'
  | 'pumping'
  | 'repairing'
  | 'verifying'
  | 'resolved';

export type ResponseScene = {
  readonly incidentId: string;
  readonly tile: { readonly x: number; readonly y: number };
  readonly phase: ResponsePhase;
  /** Progress inside the current phase, 0–1. */
  readonly progress: number;
  /** Overall response progress, 0–1. */
  readonly overall: number;
  readonly vehicleProgress: number;
  readonly crewProgress: number;
  readonly waterProgress: number;
  readonly barrierProgress: number;
  readonly repairProgress: number;
  /** Local demo choreography, never authoritative. */
  readonly demo: boolean;
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

const phaseProgress = (nowMs: number, startedAt: string | null | undefined, windowMs: number): number => {
  if (!startedAt) return 0;
  return clamp01(((nowMs - Date.parse(startedAt)) % windowMs) / windowMs);
};

/** Derive visual response from a real mission. */
export const responseSceneFor = (
  incidentId: string,
  mission: Mission | undefined,
  nowMs: number,
  tile: { readonly x: number; readonly y: number },
): ResponseScene => {
  if (!mission) {
    return {
      incidentId, tile, phase: 'idle', progress: 0, overall: 0,
      vehicleProgress: 0, crewProgress: 0, waterProgress: 0,
      barrierProgress: 0, repairProgress: 0, demo: false,
    };
  }
  const startedAt = mission.startedAt ?? null;
  const demand = Math.max(2, mission.workUnits + mission.repairUnits + 1);
  const work = clamp01((mission.workUnits + mission.repairUnits) / demand);
  const repair = clamp01(mission.repairUnits / Math.max(1, demand / 2));

  if (mission.completed) {
    return {
      incidentId, tile, phase: 'resolved', progress: 1, overall: 1,
      vehicleProgress: 1, crewProgress: 1, waterProgress: 1,
      barrierProgress: 1, repairProgress: 1, demo: false,
    };
  }

  let phase: ResponsePhase = 'idle';
  let progress = 0;
  switch (mission.stage) {
    case 'locate':
      phase = 'inspect';
      progress = phaseProgress(nowMs, startedAt, 6000);
      break;
    case 'deploy':
      phase = 'enroute';
      progress = mission.inProgress
        ? phaseProgress(nowMs, startedAt, 9000)
        : Math.min(0.15, phaseProgress(nowMs, startedAt, 9000));
      break;
    case 'stabilize':
      phase = work < 0.5 ? 'clearing' : 'pumping';
      progress = work;
      break;
    case 'repair':
      phase = mission.status === 'contained' ? 'verifying' : 'repairing';
      progress = repair;
      break;
  }

  return {
    incidentId,
    tile,
    phase,
    progress,
    overall: work,
    vehicleProgress: phase === 'enroute' ? progress : 1,
    crewProgress: phase === 'inspect' ? progress : phase === 'enroute' ? 0 : 1,
    waterProgress: clamp01(work * 1.4),
    barrierProgress: phase === 'clearing' || phase === 'pumping' ? clamp01(progress * 1.5) : 1,
    repairProgress: repair,
    demo: false,
  };
};

/** Local preview choreography so a tester can watch the whole sequence. */
export const demoResponseSceneFor = (
  incidentId: string,
  elapsedMs: number,
  tile: { readonly x: number; readonly y: number },
): ResponseScene => {
  const cycle = 30000;
  const t = Math.max(0, elapsedMs) % cycle;
  const at = (start: number, end: number): number => clamp01((t - start) / (end - start));
  let phase: ResponsePhase = 'inspect';
  let progress = at(0, 4000);
  if (t >= 4000 && t < 10000) { phase = 'enroute'; progress = at(4000, 10000); }
  else if (t >= 10000 && t < 14000) { phase = 'staged'; progress = at(10000, 14000); }
  else if (t >= 14000 && t < 20000) { phase = 'clearing'; progress = at(14000, 20000); }
  else if (t >= 20000 && t < 26000) { phase = 'pumping'; progress = at(20000, 26000); }
  else if (t >= 26000) { phase = 'verifying'; progress = at(26000, 30000); }
  return {
    incidentId,
    tile,
    phase,
    progress,
    overall: clamp01(t / 26000),
    vehicleProgress: phase === 'enroute' ? progress : t >= 10000 ? 1 : 0,
    crewProgress: t >= 10000 ? 1 : phase === 'inspect' ? progress : 0,
    waterProgress: clamp01((t - 14000) / 12000),
    barrierProgress: clamp01((t - 10000) / 4000),
    repairProgress: clamp01((t - 20000) / 6000),
    demo: true,
  };
};
