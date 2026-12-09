/**
 * The 3D street network, built from the shared streetscape layout:
 * asphalt by road class, lane markings that follow each road's direction,
 * raised pavements only on outer kerbs, planted medians between dual
 * carriageways, zebra crossings on junction approaches and signals at avenue
 * junctions. Everything static is merged into a handful of meshes, so the
 * wider city costs a few draw calls rather than one per tile.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ThreeEvent } from '@react-three/fiber';
import type { RoadClass } from '../../../shared/city';
import {
  ROAD_COLORS,
  ROAD_LAYOUTS,
  SIDES,
  STREET_METRICS,
  sideDelta,
  type RoadLayout,
  type Side,
} from '../../../shared/world/streetscape';
import { SCALE, tileAtWorld, world } from './space';

const ROAD_Y = 0.02;
const PAVEMENT_H = 0.06;

type Parts = THREE.BufferGeometry[];

/** A flat rectangle lying on the ground, centred at (x, y, z), sized along world X and Z. */
const flat = (parts: Parts, sx: number, sz: number, x: number, y: number, z: number): void => {
  const geometry = new THREE.PlaneGeometry(sx, sz);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(x, y, z);
  parts.push(geometry);
};

const block = (parts: Parts, sx: number, sy: number, sz: number, x: number, y: number, z: number): void => {
  const geometry = new THREE.BoxGeometry(sx, sy, sz);
  geometry.translate(x, y + sy / 2, z);
  parts.push(geometry);
};

/** Offset of an edge's midpoint from the tile centre, in world units. */
const edgeOffset = (side: Side, inset: number): [number, number] => {
  const { dx, dy } = sideDelta(side);
  return [dx * (SCALE / 2 - inset), dy * (SCALE / 2 - inset)];
};

const along = (side: Side): 'x' | 'z' => (side === 'n' || side === 's' ? 'x' : 'z');

type Built = {
  readonly asphalt: ReadonlyMap<RoadClass, THREE.BufferGeometry>;
  readonly yellow: THREE.BufferGeometry | null;
  readonly white: THREE.BufferGeometry | null;
  readonly pavement: THREE.BufferGeometry | null;
  readonly kerb: THREE.BufferGeometry | null;
  readonly median: THREE.BufferGeometry | null;
  readonly shrubs: readonly [number, number, number][];
  readonly signals: readonly [number, number, number][];
  readonly railing: THREE.BufferGeometry | null;
};

const merge = (parts: Parts): THREE.BufferGeometry | null => {
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged;
};

const markingsFor = (layout: RoadLayout, wx: number, wz: number, yellow: Parts, white: Parts): void => {
  const y = ROAD_Y + 0.004;
  const horizontal = layout.axis === 'h';
  const length = SCALE;
  const dashed = (offset: number): void => {
    for (const t of [-0.3, 0.05, 0.4]) {
      const at = t * SCALE;
      if (horizontal) flat(white, length * 0.22, 0.035, wx + at, y, wz + offset);
      else flat(white, 0.035, length * 0.22, wx + offset, y, wz + at);
    }
  };
  if (layout.axis !== 'junction' && layout.road !== 'bridge') {
    const median = SIDES.some((side) => layout.edges[side] === 'median');
    if (median) {
      // One carriageway of a dual pair: a dashed line between its two lanes.
      dashed(0);
    } else if (layout.road === 'avenue') {
      for (const offset of [-0.025, 0.025]) {
        if (horizontal) flat(yellow, length, 0.022, wx, y, wz + offset);
        else flat(yellow, 0.022, length, wx + offset, y, wz);
      }
    } else if (layout.road === 'street') {
      dashed(0);
    }
  }
  // Zebra crossings and stop lines on junction approaches.
  for (const side of layout.crossings) {
    const [ox, oz] = edgeOffset(side, 0.17);
    const crossAxis = along(side);
    const width = SCALE * (1 - STREET_METRICS.pavement[layout.road] * 2) * 0.92;
    for (let i = -3; i <= 3; i += 1) {
      const step = (i / 7) * width;
      if (crossAxis === 'x') flat(white, 0.07, 0.2, wx + step, y + 0.001, wz + oz);
      else flat(white, 0.2, 0.07, wx + ox, y + 0.001, wz + step);
    }
    const [sx, sz] = edgeOffset(side, 0.32);
    if (crossAxis === 'x') flat(white, width, 0.03, wx, y, wz + sz);
    else flat(white, 0.03, width, wx + sx, y, wz);
  }
};

const build = (): Built => {
  const asphaltParts = new Map<RoadClass, Parts>();
  const yellow: Parts = [];
  const white: Parts = [];
  const pavement: Parts = [];
  const kerb: Parts = [];
  const median: Parts = [];
  const railing: Parts = [];
  const shrubs: [number, number, number][] = [];
  const signals: [number, number, number][] = [];

  for (const layout of ROAD_LAYOUTS.values()) {
    if (layout.road === 'bridge') continue; // River3D draws bridge decks.
    const [wx, wz] = world(layout.x, layout.y);
    const parts = asphaltParts.get(layout.road) ?? [];
    asphaltParts.set(layout.road, parts);
    flat(parts, SCALE, SCALE, wx, ROAD_Y, wz);
    markingsFor(layout, wx, wz, yellow, white);

    const walk = STREET_METRICS.pavement[layout.road] * SCALE;
    for (const side of SIDES) {
      const edge = layout.edges[side];
      if (edge === 'kerb' || edge === 'water') {
        const [ox, oz] = edgeOffset(side, walk / 2);
        const [kx, kz] = edgeOffset(side, walk + STREET_METRICS.kerb * SCALE / 2);
        if (along(side) === 'x') {
          block(pavement, SCALE, PAVEMENT_H, walk, wx, ROAD_Y, wz + oz);
          block(kerb, SCALE, PAVEMENT_H + 0.01, STREET_METRICS.kerb * SCALE, wx, ROAD_Y, wz + kz);
        } else {
          block(pavement, walk, PAVEMENT_H, SCALE, wx + ox, ROAD_Y, wz);
          block(kerb, STREET_METRICS.kerb * SCALE, PAVEMENT_H + 0.01, SCALE, wx + kx, ROAD_Y, wz);
        }
        if (edge === 'water') {
          // Riverside promenade: a low railing along the water.
          const [rx, rz] = edgeOffset(side, 0.02);
          if (along(side) === 'x') block(railing, SCALE, 0.16, 0.025, wx, ROAD_Y + PAVEMENT_H, wz + rz);
          else block(railing, 0.025, 0.16, SCALE, wx + rx, ROAD_Y + PAVEMENT_H, wz);
        }
      } else if (edge === 'median' && (side === 's' || side === 'e')) {
        // One strip per pair, straddling the shared edge.
        const half = STREET_METRICS.medianHalf * SCALE;
        const [mx, mz] = edgeOffset(side, 0);
        if (along(side) === 'x') block(median, SCALE, 0.05, half * 2, wx, ROAD_Y, wz + mz);
        else block(median, half * 2, 0.05, SCALE, wx + mx, ROAD_Y, wz);
        if ((layout.x * 7 + layout.y * 3) % 2 === 0) shrubs.push([wx + mx, ROAD_Y + 0.12, wz + mz]);
      }
    }
    if (layout.signals) {
      // Two signal poles on opposite corners of the junction.
      const corner = SCALE / 2 - 0.06;
      signals.push([wx - corner, 0, wz - corner], [wx + corner, 0, wz + corner]);
    }
  }

  const asphalt = new Map<RoadClass, THREE.BufferGeometry>();
  for (const [road, parts] of asphaltParts) {
    const merged = merge(parts);
    if (merged) asphalt.set(road, merged);
  }
  return {
    asphalt,
    yellow: merge(yellow),
    white: merge(white),
    pavement: merge(pavement),
    kerb: merge(kerb),
    median: merge(median),
    railing: merge(railing),
    shrubs,
    signals,
  };
};

let cached: Built | null = null;
const streets = (): Built => (cached ??= build());

const SHRUB = new THREE.IcosahedronGeometry(0.09, 0);
const POLE = new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6);
const HEAD = new THREE.BoxGeometry(0.06, 0.16, 0.06);

const Instances = ({
  geometry,
  material,
  points,
  scale = 1,
}: {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly points: readonly [number, number, number][];
  readonly scale?: number;
}) => {
  const mesh = useMemo(() => {
    const instanced = new THREE.InstancedMesh(geometry, material, Math.max(1, points.length));
    const dummy = new THREE.Object3D();
    points.forEach((point, index) => {
      dummy.position.set(point[0], point[1], point[2]);
      dummy.scale.setScalar(scale * (0.85 + ((index * 37) % 10) / 30));
      dummy.updateMatrix();
      instanced.setMatrixAt(index, dummy.matrix);
    });
    instanced.count = points.length;
    instanced.castShadow = true;
    return instanced;
  }, [geometry, material, points, scale]);
  return <primitive object={mesh} />;
};

export const Streets3D = ({
  night,
  blocked,
  onSelectRoad,
}: {
  readonly night: boolean;
  readonly blocked: ReadonlySet<string>;
  readonly onSelectRoad?: ((key: string) => void) | undefined;
}) => {
  const built = streets();
  const materials = useMemo(() => ({
    asphalt: new Map<RoadClass, THREE.Material>(
      (Object.keys(ROAD_COLORS) as RoadClass[]).map((road) => [
        road,
        new THREE.MeshStandardMaterial({ color: new THREE.Color(ROAD_COLORS[road]).multiplyScalar(night ? 0.55 : 1), roughness: 0.95 }),
      ]),
    ),
    yellow: new THREE.MeshBasicMaterial({ color: night ? '#a8955a' : '#e8c95a' }),
    white: new THREE.MeshBasicMaterial({ color: night ? '#8e959b' : '#eef0ee' }),
    pavement: new THREE.MeshStandardMaterial({ color: night ? '#6d6659' : '#cfc3ab', roughness: 0.95 }),
    kerb: new THREE.MeshStandardMaterial({ color: night ? '#565048' : '#8f8676', roughness: 1 }),
    median: new THREE.MeshStandardMaterial({ color: night ? '#2c4a35' : '#5d9466', roughness: 1 }),
    railing: new THREE.MeshStandardMaterial({ color: '#b8c2c8', metalness: 0.4, roughness: 0.5 }),
    shrub: new THREE.MeshStandardMaterial({ color: night ? '#2e5638' : '#4f8f55', roughness: 0.9, flatShading: true }),
    pole: new THREE.MeshStandardMaterial({ color: '#39424a' }),
    head: new THREE.MeshStandardMaterial({ color: '#2a2f33', emissive: night ? '#ff6b4a' : '#f2b84b', emissiveIntensity: night ? 1.1 : 0.5 }),
  }), [night]);

  const signalHeads = useMemo(() => built.signals.map(([x, , z]) => [x, 0.62, z] as [number, number, number]), [built.signals]);
  const signalPoles = useMemo(() => built.signals.map(([x, , z]) => [x, 0.31, z] as [number, number, number]), [built.signals]);

  const click = (event: ThreeEvent<MouseEvent>) => {
    if (!onSelectRoad) return;
    event.stopPropagation();
    const tile = tileAtWorld(event.point.x, event.point.z);
    onSelectRoad(`${tile.x},${tile.y}`);
  };

  return (
    <group>
      {[...built.asphalt].map(([road, geometry]) => (
        <mesh key={road} geometry={geometry} material={materials.asphalt.get(road)!} receiveShadow onClick={click} />
      ))}
      {built.yellow && <mesh geometry={built.yellow} material={materials.yellow} />}
      {built.white && <mesh geometry={built.white} material={materials.white} />}
      {built.pavement && <mesh geometry={built.pavement} material={materials.pavement} receiveShadow />}
      {built.kerb && <mesh geometry={built.kerb} material={materials.kerb} />}
      {built.median && <mesh geometry={built.median} material={materials.median} receiveShadow />}
      {built.railing && <mesh geometry={built.railing} material={materials.railing} />}
      {built.shrubs.length > 0 && <Instances geometry={SHRUB} material={materials.shrub} points={built.shrubs} />}
      {built.signals.length > 0 && <Instances geometry={POLE} material={materials.pole} points={signalPoles} scale={1} />}
      {built.signals.length > 0 && <Instances geometry={HEAD} material={materials.head} points={signalHeads} scale={1} />}
      {[...blocked].map((key) => {
        const [x, y] = key.split(',').map(Number);
        if (x === undefined || y === undefined || Number.isNaN(x) || Number.isNaN(y)) return null;
        const [wx, wz] = world(x, y);
        return (
          <mesh key={`blocked-${key}`} rotation={[-Math.PI / 2, 0, 0]} position={[wx, ROAD_Y + 0.006, wz]}>
            <planeGeometry args={[SCALE * 0.9, SCALE * 0.9]} />
            <meshBasicMaterial color="#b44d4d" transparent opacity={0.55} />
          </mesh>
        );
      })}
    </group>
  );
};
