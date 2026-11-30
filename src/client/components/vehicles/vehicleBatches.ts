import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  PAINT_BASE,
  PAINT_MATERIALS,
  createVehicleMesh,
  type VehicleFamily,
} from './vehicleMeshes';
import type { TrafficKind } from '../../../shared/world/traffic';

/**
 * Pre-baked, instanced-ready geometry for the four production vehicle models.
 *
 * The city can draw up to 70 ambient cars per frame, so every family is
 * flattened into two merged buffers instead of a few hundred Object3Ds:
 *
 *  - `paint` holds the body panels. Vertex colours carry the panel shade as a
 *    ratio of the family's base colour, so `instanceColor` can repaint a whole
 *    car (the traffic simulation owns the colour) while highlights and shadows
 *    between panels survive.
 *  - `trim` holds glass, tyres, chrome and lamps in their real colours; it is
 *    never tinted, so windows stay windows no matter the body colour.
 *
 * The models face +X; the merged buffers are rotated so the long axis lies
 * along +Z, matching the orientation maths the traffic renderer uses.
 */

export type VehicleBatch = {
  readonly paint: THREE.BufferGeometry;
  readonly trim: THREE.BufferGeometry;
};

/** Models face +X; batched traffic is rotated so its long axis lies on +Z. */
const NOSE_TO_Z = -Math.PI / 2;

/** Road plane sits at y=0.02; wheels drop ~0.07 model units below the origin. */
export const AMBIENT_ROAD_Y = 0.032;

/** World size of a plain car, chosen to keep two opposing lanes from overlapping. */
export const AMBIENT_VEHICLE_SCALE = 0.17;

const KIND_SCALE: Record<TrafficKind, number> = {
  car: 1,
  taxi: 1,
  van: 1,
  bus: 1.05,
  truck: 1.05,
};

export const ambientScaleFor = (kind: TrafficKind): number => AMBIENT_VEHICLE_SCALE * KIND_SCALE[kind];

const batches = new Map<VehicleFamily, VehicleBatch>();

const luminance = (colour: THREE.Color): number => 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;

/** Bakes a mesh's placement and a flat tint into a standalone geometry. */
const bakePart = (source: THREE.Mesh, tint: THREE.Color): THREE.BufferGeometry => {
  const geometry = source.geometry.clone();
  geometry.applyMatrix4(source.matrixWorld);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = tint.r;
    colors[i * 3 + 1] = tint.g;
    colors[i * 3 + 2] = tint.b;
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
};

const mergeParts = (parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const merged = mergeGeometries([...parts], false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('vehicle batch: incompatible part geometries');
  merged.rotateY(NOSE_TO_Z);
  return merged;
};

const buildBatch = (family: VehicleFamily): VehicleBatch => {
  const model = createVehicleMesh(family);
  model.updateMatrixWorld(true);
  const base = luminance(PAINT_BASE[family].color);
  const paint: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const material = object.material;
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    if (PAINT_MATERIALS.has(material)) {
      // Panel shade as a ratio of the family's base colour: repainting the
      // car with instanceColor keeps highlights and shadows between panels.
      const shade = Math.min(2, Math.max(0.2, luminance(material.color) / base));
      paint.push(bakePart(object, new THREE.Color(shade, shade, shade)));
    } else {
      trim.push(bakePart(object, material.color.clone()));
    }
  });
  // Dispose the now-flattened source geometries so they stop lingering.
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
  if (paint.length === 0 || trim.length === 0) {
    throw new Error(`vehicle batch ${family}: empty partition`);
  }
  return { paint: mergeParts(paint), trim: mergeParts(trim) };
};

/** Cached merged geometry for a family — built once, shared by every car. */
export const vehicleBatch = (family: VehicleFamily): VehicleBatch => {
  const cached = batches.get(family);
  if (cached) return cached;
  const built = buildBatch(family);
  batches.set(family, built);
  return built;
};