/**
 * The river in 3D, built from the shared river profile: a continuous water
 * surface with curved banks and variable width, deeper colour mid-channel,
 * a sandy shoreline and reeds where the bank is open, stone quay walls where
 * it meets the city, slow flow streaks, and bridges with decks, pavements,
 * side railings and piers.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRIDGE_ROWS, CITY, RIVER_X } from '../../../shared/city';
import { RIVERBANK_LOTS, RIVER_PROFILE, type RiverSample } from '../../../shared/world/streetscape';
import { SCALE, world } from './space';

const WATER_Y = 0.012;

/** A strip between two x-lines that follow the river profile, with per-vertex colours. */
const strip = (
  samples: readonly RiverSample[],
  columns: readonly { readonly x: (s: RiverSample) => number; readonly color: THREE.Color }[],
  y: number,
): THREE.BufferGeometry => {
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const width = columns.length;
  samples.forEach((sample, row) => {
    for (const column of columns) {
      const [wx, wz] = world(column.x(sample), sample.y);
      positions.push(wx, y, wz);
      colors.push(column.color.r, column.color.g, column.color.b);
    }
    if (row === 0) return;
    for (let c = 0; c < width - 1; c += 1) {
      const a = (row - 1) * width + c;
      const b = row * width + c;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

const nearBridge = (y: number): boolean => [...BRIDGE_ROWS].some((row) => Math.abs(y - row) < 0.55);

type RiverGeometry = {
  readonly water: THREE.BufferGeometry;
  readonly shore: THREE.BufferGeometry;
  readonly quay: THREE.BufferGeometry;
  readonly reeds: readonly [number, number, number, number][];
  readonly rocks: readonly [number, number, number, number][];
};

const buildRiver = (night: boolean): RiverGeometry => {
  const shallow = new THREE.Color(night ? '#2f7590' : '#3f93a8');
  const deep = new THREE.Color(night ? '#1a4d68' : '#1c587a');
  const middle = new THREE.Color(night ? '#23617c' : '#2a7192');
  const water = strip(RIVER_PROFILE, [
    { x: (s) => s.west, color: shallow },
    { x: (s) => s.west + (s.east - s.west) * 0.3, color: middle },
    { x: (s) => (s.west + s.east) / 2, color: deep },
    { x: (s) => s.west + (s.east - s.west) * 0.7, color: middle },
    { x: (s) => s.east, color: shallow },
  ], WATER_Y);

  // Sandy shoreline just outside the east waterline (and a thin margin west).
  const sand = new THREE.Color(night ? '#4d4636' : '#a89a72');
  const wetSand = new THREE.Color(night ? '#3a3a33' : '#7d7a62');
  const shore = strip(RIVER_PROFILE, [
    { x: (s) => s.west - 0.03, color: wetSand },
    { x: (s) => s.east, color: wetSand },
    { x: (s) => s.east + 0.07, color: sand },
  ], WATER_Y - 0.006);

  // Stone quay walls: along the west bank (the riverside road) everywhere,
  // and along the east bank wherever it does not open into a free lot.
  const quayParts: THREE.BufferGeometry[] = [];
  const openLots = new Set(RIVERBANK_LOTS.map((lot) => lot.y));
  for (let i = 1; i < RIVER_PROFILE.length; i += 1) {
    const a = RIVER_PROFILE[i - 1]!;
    const b = RIVER_PROFILE[i]!;
    const mid = (a.y + b.y) / 2;
    if (nearBridge(mid)) continue;
    const length = (b.y - a.y) * SCALE + 0.01;
    const add = (x: number): void => {
      const [wx, wz] = world(x, mid);
      const wall = new THREE.BoxGeometry(0.05, 0.075, length);
      wall.translate(wx, 0.035, wz);
      quayParts.push(wall);
    };
    add((a.west + b.west) / 2 - 0.015);
    if (!openLots.has(Math.round(mid))) add((a.east + b.east) / 2 + 0.015);
  }
  const quay = mergeGeometries(quayParts, false);
  for (const part of quayParts) part.dispose();

  // Reeds and rocks along the open east bank, placed deterministically.
  const reeds: [number, number, number, number][] = [];
  const rocks: [number, number, number, number][] = [];
  for (const sample of RIVER_PROFILE) {
    if (!openLots.has(Math.round(sample.y))) continue;
    const seed = Math.abs(Math.sin(sample.y * 12.9898) * 43758.5453) % 1;
    const [wx, wz] = world(sample.east + 0.02 + seed * 0.08, sample.y);
    reeds.push([wx, 0, wz, 0.7 + seed * 0.6]);
    const [rx, rz] = world(sample.east + 0.04, sample.y + 0.1);
    reeds.push([rx, 0, rz, 0.6 + (1 - seed) * 0.5]);
    if (seed > 0.62) {
      const [kx, kz] = world(sample.east - 0.03, sample.y);
      rocks.push([kx, 0.02, kz, 0.6 + seed * 0.5]);
    }
  }
  return { water, shore, quay, reeds, rocks };
};

const REED = new THREE.ConeGeometry(0.018, 0.24, 4);
REED.translate(0, 0.12, 0);
const ROCK = new THREE.DodecahedronGeometry(0.05, 0);

const Scatter = ({
  geometry,
  material,
  items,
}: {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly items: readonly [number, number, number, number][];
}) => {
  const mesh = useMemo(() => {
    const instanced = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
    const dummy = new THREE.Object3D();
    items.forEach(([x, y, z, s], index) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, index * 1.7, (index % 3 - 1) * 0.12);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      instanced.setMatrixAt(index, dummy.matrix);
    });
    instanced.count = items.length;
    return instanced;
  }, [geometry, material, items]);
  return <primitive object={mesh} />;
};

/** Slow, faint streaks drifting downstream — restrained surface movement. */
const FlowStreaks = ({ night }: { readonly night: boolean }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = 14;
  const geometry = useMemo(() => {
    const plane = new THREE.PlaneGeometry(0.035, 0.55);
    plane.rotateX(-Math.PI / 2);
    return plane;
  }, []);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: night ? '#9fd3e6' : '#cfeaf2', transparent: true, opacity: night ? 0.24 : 0.2, depthWrite: false }),
    [night],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const top = RIVER_PROFILE[0]!.y;
  const span = RIVER_PROFILE[RIVER_PROFILE.length - 1]!.y - top;
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < count; i += 1) {
      const y = top + ((i / count) * span + clock.elapsedTime * 0.18 * (0.7 + (i % 4) * 0.12)) % span;
      const sample = RIVER_PROFILE[Math.min(RIVER_PROFILE.length - 1, Math.max(0, Math.round((y - top) / 0.25)))]!;
      const lane = 0.25 + ((i * 37) % 50) / 100;
      const [wx, wz] = world(sample.west + (sample.east - sample.west) * lane, y);
      dummy.position.set(wx, WATER_Y + 0.003, wz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, material, count]} frustumCulled={false} />;
};

/** A road bridge across the river: deck, pavements, side railings and piers. */
const Bridge = ({ row, night }: { readonly row: number; readonly night: boolean }) => {
  const samples = RIVER_PROFILE.filter((sample) => Math.abs(sample.y - row) <= 0.5);
  const west = Math.min(...samples.map((s) => s.west), RIVER_X - 0.5);
  const east = Math.max(...samples.map((s) => s.east), RIVER_X + 0.5);
  const [x0] = world(west - 0.08, row);
  const [x1, wz] = world(east + 0.08, row);
  const length = x1 - x0;
  const cx = (x0 + x1) / 2;
  const deck = SCALE * 0.96;
  const deckColor = night ? '#5f676d' : '#8d979e';
  return (
    <group position={[cx, 0, wz]}>
      <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[length, 0.08, deck]} />
        <meshStandardMaterial color={deckColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.145, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[length, 0.022]} />
        <meshBasicMaterial color={night ? '#a8955a' : '#e8c95a'} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[0, 0.16, side * (deck / 2 - 0.07)]}>
            <boxGeometry args={[length, 0.035, 0.14]} />
            <meshStandardMaterial color={night ? '#6d6659' : '#cfc3ab'} roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.25, side * (deck / 2 - 0.01)]}>
            <boxGeometry args={[length, 0.025, 0.025]} />
            <meshStandardMaterial color="#c2ccd2" metalness={0.4} roughness={0.5} />
          </mesh>
          {[-0.42, -0.14, 0.14, 0.42].map((t) => (
            <mesh key={t} position={[t * length, 0.21, side * (deck / 2 - 0.01)]}>
              <boxGeometry args={[0.022, 0.09, 0.022]} />
              <meshStandardMaterial color="#c2ccd2" />
            </mesh>
          ))}
        </group>
      ))}
      {[-0.22, 0.22].map((t) => (
        <mesh key={`pier-${t}`} position={[t * length, 0.03, 0]}>
          <boxGeometry args={[0.12, 0.12, deck * 0.7]} />
          <meshStandardMaterial color={night ? '#4b4f52' : '#7e8589'} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
};

export const River3D = ({ night }: { readonly night: boolean }) => {
  const river = useMemo(() => buildRiver(night), [night]);
  const materials = useMemo(() => ({
    water: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.3, transparent: true, opacity: 0.94 }),
    shore: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    quay: new THREE.MeshStandardMaterial({ color: night ? '#5a5650' : '#8d8676', roughness: 1 }),
    reed: new THREE.MeshStandardMaterial({ color: night ? '#3c5233' : '#7d9a4f', roughness: 0.9, flatShading: true }),
    rock: new THREE.MeshStandardMaterial({ color: night ? '#55585a' : '#8e9293', roughness: 1, flatShading: true }),
  }), [night]);
  const bridges = useMemo(
    () => CITY.tiles.filter((tile) => tile.terrain === 'bridge').map((tile) => tile.y),
    [],
  );
  return (
    <group>
      <mesh geometry={river.shore} material={materials.shore} receiveShadow />
      <mesh geometry={river.water} material={materials.water} receiveShadow />
      <mesh geometry={river.quay} material={materials.quay} castShadow />
      <Scatter geometry={REED} material={materials.reed} items={river.reeds} />
      <Scatter geometry={ROCK} material={materials.rock} items={river.rocks} />
      <FlowStreaks night={night} />
      {bridges.map((row) => <Bridge key={row} row={row} night={night} />)}
    </group>
  );
};
