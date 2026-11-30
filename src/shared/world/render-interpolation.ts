/**
 * Rendering interpolation. CLIENT-SIDE SMOOTHING ONLY.
 *
 * Shared game results are server-authoritative; these pure helpers compute a
 * smooth pose between server timestamps. Clients never write shared truth from
 * interpolated values. See `vehiclePoseAt`.
 */
export { vehiclePoseAt, smoothOrientation, segmentOrientation, normalizeAngle, routeScreenPoints, travelProgressAt, liveStatusAt, vehicleToCityUnit } from './vehicles';
export { pointAlongRoute } from '../routing';
export type { VehiclePose } from './vehicles';
