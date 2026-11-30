/**
 * Incident simulation (Phase E). Re-exports the deterministic incident layer.
 * Connected to real world effects; see `applyVehicleWork`.
 */
export { applyVehicleWork } from './dispatch';
export { applyIncidentDamage } from '../engine';
export { evolveCity, escalationLevelFor, evolutionLevelFor, missionForIncident } from '../engine';
export type { Severity, IncidentCategory } from '../types';
