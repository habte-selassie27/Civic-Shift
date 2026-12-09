import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  BUILDING_PROFILE,
  CITY,
  DISTRICTS,
  districtCenter,
  type CityBuilding,
} from '../../shared/city';
import type { DistrictId } from '../../shared/types';
import type { CameraControls } from '../cameraControls';
import { VehicleModel } from './vehicles/VehicleModel';
import { familyForVariant, type VehicleFamily } from './vehicles/vehicleMeshes';
import { variantForTrafficKind, variantForUnitType } from './vehicles/vehicleCatalog';
import { ambientScaleFor, AMBIENT_ROAD_Y, vehicleBatch } from './vehicles/vehicleBatches';
import { DEPOT, findRoute, pointAlongRoute } from '../../shared/routing';
import { roadKeyFor } from '../../shared/world/road-graph';
import {
  QUALITY_SETTINGS,
  VISIBLE_PEDESTRIAN_TARGET,
  VISIBLE_VEHICLE_TARGET,
  type QualityTier,
} from '../../shared/performance';
import type { ViewIncident } from '../../shared/api';
import type { CityUnit, Mission, StructureCondition } from '../../shared/types';
import type { EnvironmentView } from '../../shared/world/environment';
import { createTrafficRoutes, trafficPosesAt } from '../../shared/world/traffic';
import { hashString } from '../../shared/daily';
import { createPedestrianRoutes, pedestrianPosesAt } from '../../shared/world/pedestrians';
import { IncidentVisuals3D } from './IncidentVisuals3D';
import type { ResponseScene } from '../../shared/world/response';

type City3DProps = {
  readonly incidents: readonly ViewIncident[];
  readonly responseScenes?: readonly ResponseScene[];
  readonly missions: readonly Mission[];
  readonly units: readonly CityUnit[];
  readonly selectedIncidentId: string | null;
  readonly selectedBuilding: string | null;
  readonly onSelectIncident: (id: string) => void;
  readonly onSelectBuilding: (key: string) => void;
  readonly weather: string;
  readonly hour: number;
  readonly conditions?: Readonly<Record<string, StructureCondition>>;
  readonly focus?: { readonly x: number; readonly y: number } | null;
  readonly roadStates?: Readonly<Record<string, { health: number; blocked: boolean }>>;
  readonly onSelectRoad?: (key: string) => void;
  readonly civilianState?: Readonly<Record<string, { atRisk: number; safety: number }>>;
  readonly environment?: EnvironmentView;
  readonly cycleId?: string;
  readonly selectedUnitId?: string | null;
  readonly onSelectUnit?: (id: string) => void;
  readonly focusedDistrict?: string | null;
  readonly onWebGLFailure?: (() => void) | undefined;
  readonly qualityTier?: QualityTier;
  readonly onPerfSample?: ((sample: PerfSample) => void) | undefined;
  readonly onCameraReady?: ((controls: CameraControls) => void) | undefined;
  readonly cameraLocked?: boolean | undefined;
  /** Called by Reset so the app can clear district/selection focus too. */
  readonly onReset?: (() => void) | undefined;
};

export type PerfSample = { readonly fps: number; readonly calls: number; readonly triangles: number };

const SCALE = 1.15;

/** How long a focused district stays lit in the 3D city before fading out. */
const DISTRICT_HIGHLIGHT_MS = 10_000;
const world = (x: number, y: number): [number, number] => [
  (x - 3) * SCALE,
  (y - 3) * SCALE,
];

/**
 * Home isometric camera offset from the city centre (the initial camera pose).
 * 35.26 degrees above the ground — the classic 2:1 isometric angle. A steeper
 * camera squashes the square city into a narrow diamond, so a wide panel ends
 * up mostly empty; this angle lets the city use the panel's full width.
 */
export const HOME_OFFSET = new THREE.Vector3(9.5, 9.5, 9.5);

/** World-space span of the city tiles. */
const citySpan = (): { minX: number; maxX: number; minZ: number; maxZ: number } | null => {
  let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
  for (const tile of CITY.tiles) {
    const [wx, wz] = world(tile.x, tile.y);
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  return Number.isFinite(minX) ? { minX, maxX, minZ, maxZ } : null;
};

/** World-space centre of the city footprint. The camera must look HERE — the
 *  world origin (0,0,0) is a corner of the map, so framing it crops the city. */
export const cityCenterPoint = (): THREE.Vector3 => {
  const span = citySpan();
  if (!span) return new THREE.Vector3(0, 0.4, 0);
  return new THREE.Vector3((span.minX + span.maxX) / 2, 0.4, (span.minZ + span.maxZ) / 2);
};

/** Grass/ground plane under the city: sized to the city footprint and centred
 *  on it (it used to be a fixed 14x14 plane parked at the world origin, which
 *  stuck out past the map and got cropped by the camera fit). */
export const groundPlane = (): { width: number; depth: number; cx: number; cz: number } => {
  const span = citySpan();
  if (!span) return { width: 14, depth: 14, cx: 0, cz: 0 };
  // The widened city is a rectangle (28 x 20 tiles), so the ground is too.
  return {
    width: span.maxX - span.minX + SCALE * 1.24,
    depth: span.maxZ - span.minZ + SCALE * 1.24,
    cx: (span.minX + span.maxX) / 2,
    cz: (span.minZ + span.maxZ) / 2,
  };
};

/** Every world-space corner that must stay on screen: terrain edges + building roofs. */
let cityCornerCache: THREE.Vector3[] | null = null;
export const cityCorners = (): THREE.Vector3[] => {
  if (cityCornerCache) return cityCornerCache;
  const half = SCALE * 0.62;
  const points: THREE.Vector3[] = [];
  for (const tile of CITY.tiles) {
    const [wx, wz] = world(tile.x, tile.y);
    points.push(
      new THREE.Vector3(wx - half, 0, wz - half),
      new THREE.Vector3(wx + half, 0, wz - half),
      new THREE.Vector3(wx - half, 0, wz + half),
      new THREE.Vector3(wx + half, 0, wz + half),
    );
  }
  for (const building of CITY.buildings) {
    const [wx, wz] = world(building.x, building.y);
    const top = BUILDING_PROFILE[building.kind]?.height ?? 1;
    points.push(
      new THREE.Vector3(wx - half, top, wz - half),
      new THREE.Vector3(wx + half, top, wz - half),
      new THREE.Vector3(wx - half, top, wz + half),
      new THREE.Vector3(wx + half, top, wz + half),
    );
  }
  cityCornerCache = points;
  return points;
};

/** Largest zoom that keeps the WHOLE city inside the viewport for the camera's
 *  current orientation. Projects the real bounds onto the camera's screen axes
 *  instead of assuming a top-down view, so nothing gets cropped. */
export const projectedFitZoom = (
  ortho: THREE.OrthographicCamera,
  size: { readonly width: number; readonly height: number },
): number => {
  ortho.updateMatrixWorld(true);
  const e = ortho.matrixWorld.elements;
  const right = new THREE.Vector3(e[0], e[1], e[2]);
  const up = new THREE.Vector3(e[4], e[5], e[6]);
  const eye = ortho.position;
  let halfW = 0;
  let halfH = 0;
  for (const point of cityCorners()) {
    const dx = point.x - eye.x;
    const dy = point.y - eye.y;
    const dz = point.z - eye.z;
    const w = Math.abs(dx * right.x + dy * right.y + dz * right.z);
    const h = Math.abs(dx * up.x + dy * up.y + dz * up.z);
    if (w > halfW) halfW = w;
    if (h > halfH) halfH = h;
  }
  const margin = 1.04;
  const fitW = size.width / Math.max(0.001, 2 * halfW * margin);
  const fitH = size.height / Math.max(0.001, 2 * halfH * margin);
  return Math.max(2, Math.min(fitW, fitH));
};

/** Zoom limited only by width, so the city spans the full panel horizontally.
 *  The top/bottom may be cropped — use this for a wide-city presentation. */
export const projectedWidthZoom = (
  ortho: THREE.OrthographicCamera,
  size: { readonly width: number; readonly height: number },
): number => {
  ortho.updateMatrixWorld(true);
  const e = ortho.matrixWorld.elements;
  const right = new THREE.Vector3(e[0], e[1], e[2]);
  const eye = ortho.position;
  let halfW = 0;
  for (const point of cityCorners()) {
    const dx = point.x - eye.x;
    const dy = point.y - eye.y;
    const dz = point.z - eye.z;
    halfW = Math.max(halfW, Math.abs(dx * right.x + dy * right.y + dz * right.z));
  }
  return Math.max(2, size.width / Math.max(0.001, 2 * halfW * 1.01));
};

/** Moves the camera onto the home isometric angle and frames the entire city. */
const applyCityFit = (
  ortho: THREE.OrthographicCamera,
  size: { readonly width: number; readonly height: number },
  controls?: unknown,
): number => {
  const target = cityCenterPoint();
  ortho.position.copy(target).add(HOME_OFFSET);
  ortho.lookAt(target);
  ortho.updateMatrixWorld(true);
  ortho.zoom = projectedFitZoom(ortho, size);
  ortho.updateProjectionMatrix();
  const orbit = controls as { target?: THREE.Vector3; update?: () => void } | null | undefined;
  if (orbit?.target) { orbit.target.copy(target); orbit.update?.(); }
  return ortho.zoom;
};

const incidentColor = (severity: string): string =>
  severity === 'critical' ? '#ff6b6b'
    : severity === 'high' ? '#f2b84b'
      : severity === 'moderate' ? '#69d6a0' : '#74bdf0';

const WindowRow = ({ height, lit }: { readonly height: number; readonly lit: boolean }) => (
  <group>
    {[-0.24, 0, 0.24].map((x) => (
      <mesh key={`front-${x}`} position={[x, height * 0.62, 0.395]}>
        <boxGeometry args={[0.1, 0.13, 0.02]} />
        <meshStandardMaterial
          color={lit ? '#ffd98a' : '#4a6472'}
          emissive={lit ? '#ffb54a' : '#000000'}
          emissiveIntensity={lit ? 0.55 : 0}
        />
      </mesh>
    ))}
    {[-0.24, 0, 0.24].map((z) => (
      <mesh key={`side-${z}`} position={[0.395, height * 0.62, z]}>
        <boxGeometry args={[0.02, 0.13, 0.1]} />
        <meshStandardMaterial
          color={lit ? '#ffd98a' : '#4a6472'}
          emissive={lit ? '#ffb54a' : '#000000'}
          emissiveIntensity={lit ? 0.55 : 0}
        />
      </mesh>
    ))}
  </group>
);

const Worker = () => {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.position.x = 0.18 + Math.sin(clock.elapsedTime * 3) * 0.16;
      ref.current.position.y = 0.18 + Math.abs(Math.sin(clock.elapsedTime * 3)) * 0.06;
    }
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.1, 10, 10]} />
      <meshStandardMaterial color="#ffd08a" emissive="#f2a65a" emissiveIntensity={0.5} />
    </mesh>
  );
};

const Smoke = ({
  position,
  enabled = true,
}: {
  readonly position: [number, number, number];
  readonly enabled?: boolean | undefined;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.children.forEach((child, index) => {
      child.position.y = 0.1 + ((clock.elapsedTime * 0.28 + index * 0.3) % 1) * 0.9;
      child.scale.setScalar(0.6 + ((clock.elapsedTime * 0.28 + index * 0.3) % 1) * 0.9);
    });
  });
  if (!enabled) return null;
  return (
    <group ref={ref} position={position}>
      {[0, 1, 2].map((index) => (
        <mesh key={index}>
          <sphereGeometry args={[0.11, 8, 8]} />
          <meshStandardMaterial color="#cdd6da" transparent opacity={0.32} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

const Building = ({
  tile,
  selected,
  condition,
  night,
  smokeEnabled = true,
  onSelect,
}: {
  readonly tile: CityBuilding;
  readonly selected: boolean;
  readonly condition?: StructureCondition | undefined;
  readonly night: boolean;
  readonly smokeEnabled?: boolean | undefined;
  readonly onSelect: (key: string) => void;
}) => {
  const [wx, wz] = world(tile.x, tile.y);
  const h = BUILDING_PROFILE[tile.kind].height;
  const damaged = condition === 'damaged';
  const worksite = condition === 'worksite';
  const restored = condition === 'restored';
  const baseColor = damaged ? '#6b6259' : BUILDING_PROFILE[tile.kind].color;
  const emissive = selected
    ? '#f2a65a'
    : restored
      ? '#69d6a0'
      : night
        ? '#2b3c4a'
        : '#000000';

  return (
    <group
      position={[wx, 0, wz]}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(tile.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow>
        <circleGeometry args={[0.58, 20]} />
        <meshStandardMaterial color="#0b141d" transparent opacity={0.3} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, h / 2, 0]}>
        <boxGeometry args={[0.82, h, 0.82]} />
        <meshStandardMaterial color={baseColor} emissive={emissive} emissiveIntensity={selected ? 0.6 : restored ? 0.2 : 0.08} roughness={0.75} />
      </mesh>
      <WindowRow height={h} lit={night || restored} />
      {tile.kind !== 'bridge' && (
        <mesh castShadow position={[0, h + 0.07, 0]}>
          <boxGeometry args={[0.94, 0.14, 0.94]} />
          <meshStandardMaterial color={damaged ? '#4d453e' : '#8d7a68'} roughness={0.8} />
        </mesh>
      )}
      {tile.kind === 'hospital' && (
        <group position={[0, h + 0.2, 0]}>
          <mesh><boxGeometry args={[0.3, 0.1, 0.06]} /><meshStandardMaterial color="#ff5d5d" emissive="#ff5d5d" emissiveIntensity={0.7} /></mesh>
          <mesh><boxGeometry args={[0.1, 0.3, 0.06]} /><meshStandardMaterial color="#ff5d5d" emissive="#ff5d5d" emissiveIntensity={0.7} /></mesh>
        </group>
      )}
      {(tile.kind === 'fire' || tile.kind === 'civic' || tile.kind === 'tower') && (
        <mesh position={[0, h + 0.22, 0]}>
          <sphereGeometry args={[0.075, 10, 10]} />
          <meshStandardMaterial color="#ff6b6b" emissive="#ff4444" emissiveIntensity={1.2} />
        </mesh>
      )}
      {tile.kind === 'power' || tile.kind === 'power_station' && (
        <group>
          {[-0.22, 0.18].map((x, i) => (
            <group key={x} position={[x, h + 0.1, -0.1]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.1, 0.12, 0.45, 8]} />
                <meshStandardMaterial color="#5d6870" />
              </mesh>
              <Smoke position={[0, 0.35 + i * 0.1, 0]} enabled={smokeEnabled} />
            </group>
          ))}
        </group>
      )}
      {tile.kind === 'water' || tile.kind === 'water_plant' && (
        <mesh position={[0, h + 0.28, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.32, 12]} />
          <meshStandardMaterial color="#9fc7cf" metalness={0.2} roughness={0.5} />
        </mesh>
      )}
      {tile.kind === 'factory' && (
        <group>
          <mesh position={[-0.2, h + 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.12, 0.5, 8]} />
            <meshStandardMaterial color="#6c6259" />
          </mesh>
          <Smoke position={[-0.2, h + 0.55, 0]} enabled={smokeEnabled} />
        </group>
      )}
      {tile.kind === 'civic' || tile.kind === 'city_hall' && (
        <mesh position={[0, h + 0.14, 0]}>
          <sphereGeometry args={[0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#c9b78f" metalness={0.15} roughness={0.6} />
        </mesh>
      )}
      {tile.kind === 'market' && (
        <group>
          {[-0.3, 0, 0.3].map((x) => (
            <mesh key={x} position={[x, h + 0.08, 0.44]}>
              <boxGeometry args={[0.24, 0.04, 0.18]} />
              <meshStandardMaterial color={x === 0 ? '#f2a65a' : '#e8d2a0'} />
            </mesh>
          ))}
        </group>
      )}
      {(damaged || worksite) && (
        <mesh position={[0, h * 0.55, 0.43]} rotation={[0, 0, 0.65]}>
          <boxGeometry args={[0.55, 0.045, 0.03]} />
          <meshStandardMaterial color={damaged ? '#ff5d5d' : '#f2a65a'} emissive={damaged ? '#ff4444' : '#f2a65a'} emissiveIntensity={0.8} />
        </mesh>
      )}
      {worksite && (
        <group>
          {[-0.42, 0.42].map((x) => (
            <mesh key={x} position={[x, h / 2 + 0.1, 0.44]}>
              <boxGeometry args={[0.05, h + 0.4, 0.05]} />
              <meshStandardMaterial color="#f2a65a" emissive="#f2a65a" emissiveIntensity={0.4} />
            </mesh>
          ))}
          <mesh position={[0, h + 0.34, 0.44]}>
            <boxGeometry args={[0.9, 0.06, 0.06]} />
            <meshStandardMaterial color="#ffd08a" />
          </mesh>
          <group position={[0, 0, 0.48]}><Worker /></group>
        </group>
      )}
    </group>
  );
};

const PITCHED_ROOF_KINDS = new Set<CityBuilding['kind']>([
  'home', 'apartment', 'shop', 'restaurant', 'school', 'shelter', 'warehouse', 'community',
]);

/** Canopy reaches just above a home's roof while staying inside its tile. */
const TREE_RADIUS = 0.34;
const TREE_HEIGHT = 1.05;

const Trees = ({ max }: { readonly max: number }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.ConeGeometry(TREE_RADIUS, TREE_HEIGHT, 7), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3f7a55', roughness: 0.9 }), []);
  const spots = useMemo(
    () =>
      CITY.tiles.filter(
        (tile) =>
          tile.terrain === 'grass' &&
          !CITY.buildings.some((building) => building.x === tile.x && building.y === tile.y) &&
          (tile.x * 5 + tile.y) % 4 === 0,
      ),
    [],
  );
  const visible = spots.slice(0, max);
  // Gentle wind: the whole canopy sways together, never individual leaves.
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let index = 0; index < visible.length; index += 1) {
      const tile = visible[index]!;
      const [wx, wz] = world(tile.x, tile.y);
      dummy.position.set(wx, TREE_HEIGHT / 2 + 0.005, wz);
      dummy.rotation.set(0, (index % 5) * 0.5, Math.sin(clock.elapsedTime * 1.1 + index * 0.7) * 0.045);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (visible.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, visible.length]} castShadow />;
};

const Roofs = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.ConeGeometry(0.66, 0.42, 4), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8b5e4b', roughness: 0.85 }), []);
  const buildings = useMemo(
    () => CITY.buildings.filter((building) => PITCHED_ROOF_KINDS.has(building.kind)),
    [],
  );
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    buildings.forEach((building, index) => {
      const [wx, wz] = world(building.x, building.y);
      const height = BUILDING_PROFILE[building.kind].height;
      dummy.position.set(wx, height + 0.22, wz);
      dummy.rotation.y = Math.PI / 4;
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      color.set(BUILDING_PROFILE[building.kind].color).multiplyScalar(0.65);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [buildings]);
  if (buildings.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, buildings.length]} castShadow />;
};

const Windows = ({ night }: { readonly night: boolean }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(0.11, 0.14, 0.02), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: night ? '#ffd98a' : '#54707e',
        emissive: night ? '#ffb54a' : '#000000',
        emissiveIntensity: night ? 0.8 : 0,
      }),
    [night],
  );
  const spots = useMemo(
    () =>
      CITY.buildings.flatMap((building) =>
        [-0.22, 0.22].map((offset) => ({
          building,
          offset,
        })),
      ),
    [],
  );
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    spots.forEach(({ building, offset }, index) => {
      const [wx, wz] = world(building.x, building.y);
      const height = BUILDING_PROFILE[building.kind].height;
      dummy.position.set(wx + offset, height * 0.62, wz + 0.42);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [spots]);
  if (spots.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, spots.length]} />;
};

/** Convert the simulation's screen-space travel angle into a world Y rotation for
 *  a vehicle whose long axis lies along +Z.
 *
 *  The shared simulation measures orientation on the 2:1 isometric screen
 *  (TILE_WIDTH/TILE_HEIGHT = 2), while the 3D city lays the grid out on the
 *  XZ plane: grid +X -> world +X, grid +Y -> world +Z. Solving the screen
 *  projection for the rotation that sends +Z to (dx, dy) gives the 2*sin + cos
 *  form below; the previous 1:1 form was up to 18.4 degrees off on
 *  axis-aligned roads.
 */
export const rotationFromScreenAngle = (angle: number): number => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return Math.atan2(2 * s + c, 2 * s - c);
};

/**
 * Ambient traffic on the real road graph. Poses come from the shared pure
 * simulation, so the SVG and 3D renderers show the same cars in the same
 * places, obeying closures, floods and traffic signals.
 */
/** Body paint: vertex colours carry the panel shade, `instanceColor` the car's
 *  simulated colour. Shared by every ambient car in the scene. */
const TRAFFIC_PAINT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.7,
  metalness: 0.05,
});

/** Glass, tyres, chrome and lamps keep their real colours — never tinted. */
const TRAFFIC_TRIM = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.4,
  metalness: 0.2,
});

const STOPPED_TINT = '#d4625d';

const markDirty = (
  paintMeshes: Map<VehicleFamily, THREE.InstancedMesh>,
  trimMeshes: Map<VehicleFamily, THREE.InstancedMesh>,
): void => {
  for (const mesh of paintMeshes.values()) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  for (const mesh of trimMeshes.values()) mesh.instanceMatrix.needsUpdate = true;
};

const AmbientTraffic = ({
  blockedRoads,
  max,
  cycleId,
  wet,
  waterLevel,
}: {
  readonly blockedRoads: ReadonlySet<string>;
  readonly max: number;
  readonly cycleId: string;
  readonly wet: boolean;
  readonly waterLevel: number;
}) => {
  const paintMeshes = useRef(new Map<VehicleFamily, THREE.InstancedMesh>());
  const trimMeshes = useRef(new Map<VehicleFamily, THREE.InstancedMesh>());
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const blockedKey = useMemo(() => [...blockedRoads].sort().join('|'), [blockedRoads]);
  const count = Math.max(4, max);
  const routes = useMemo(
    () => createTrafficRoutes({
      count,
      cycleId,
      blocked: new Set(blockedKey.length > 0 ? blockedKey.split('|') : []),
    }),
    [blockedKey, cycleId, count],
  );

  /** Families share one merged model each, so the whole stream is a handful
   *  of instanced draws instead of one mesh per car. */
  const layout = useMemo(() => {
    const counts = new Map<VehicleFamily, number>();
    const slots = routes.map((route) => {
      const family = familyForVariant(variantForTrafficKind(route.kind, hashString(route.id) % 3));
      const slot = counts.get(family) ?? 0;
      counts.set(family, slot + 1);
      return { family, slot };
    });
    return { counts, slots };
  }, [routes]);

  useFrame(() => {
    const poses = trafficPosesAt(routes, Date.now(), { wet, waterLevel });
    for (let i = 0; i < poses.length; i += 1) {
      const pose = poses[i];
      const place = layout.slots[i];
      if (!pose || !place) continue;
      const [wx, wz] = world(pose.x, pose.y);
      dummy.position.set(wx, AMBIENT_ROAD_Y, wz);
      dummy.rotation.set(0, rotationFromScreenAngle(pose.orientation), 0);
      dummy.scale.setScalar(ambientScaleFor(pose.kind));
      dummy.updateMatrix();
      tint.set(pose.stopped ? STOPPED_TINT : pose.color);
      const paint = paintMeshes.current.get(place.family);
      const trim = trimMeshes.current.get(place.family);
      if (paint) {
        paint.setMatrixAt(place.slot, dummy.matrix);
        paint.setColorAt(place.slot, tint);
      }
      if (trim) trim.setMatrixAt(place.slot, dummy.matrix);
    }
    markDirty(paintMeshes.current, trimMeshes.current);
  });

  if (routes.length === 0) return null;
  return (
    <>
      {[...layout.counts].map(([family, vehicles]) => (
        <group key={family}>
          <instancedMesh
            ref={(mesh) => { if (mesh) paintMeshes.current.set(family, mesh); else paintMeshes.current.delete(family); }}
            args={[vehicleBatch(family).paint, TRAFFIC_PAINT, vehicles]}
            castShadow
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={(mesh) => { if (mesh) trimMeshes.current.set(family, mesh); else trimMeshes.current.delete(family); }}
            args={[vehicleBatch(family).trim, TRAFFIC_TRIM, vehicles]}
            castShadow
            receiveShadow
            frustumCulled={false}
          />
        </group>
      ))}
    </>
  );
};

const WaterRipples = ({ wet }: { readonly wet: boolean }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.RingGeometry(0.22, 0.29, 16), []);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#a9d8ee', transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
    [],
  );
  const tiles = useMemo(() => CITY.tiles.filter((tile) => tile.terrain === 'water'), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    tiles.forEach((tile, index) => {
      const [wx, wz] = world(tile.x, tile.y);
      const pulse = 0.75 + Math.sin(clock.elapsedTime * 1.4 + index) * 0.25;
      dummy.position.set(wx, 0.07, wz);
      dummy.rotation.x = -Math.PI / 2;
      dummy.scale.setScalar(pulse);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (tiles.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, material, tiles.length]} visible={wet || tiles.length > 0} />
  );
};

/** Raised pavement lanes on BOTH sides of every carriageway (bridges excluded).
 *  Pedestrian routes use the shared lane offset so citizens walk on these strips
 *  instead of through traffic. */
const Sidewalks = () => {
  const segments = useMemo(() => {
    const keys = new Set(CITY.roads.map((road) => roadKeyFor(road.x, road.y)));
    type Segment = {
      readonly key: string;
      readonly position: [number, number, number];
      readonly size: [number, number, number];
      readonly curbPosition: [number, number, number];
      readonly curbSize: [number, number, number];
    };
    const result: Segment[] = [];
    const edge = SCALE / 2 - 0.1;
    const width = 0.2;
    for (const road of CITY.roads) {
      if (road.terrain === 'bridge') continue;
      const [wx, wz] = world(road.x, road.y);
      const horizontal = keys.has(roadKeyFor(road.x - 1, road.y)) || keys.has(roadKeyFor(road.x + 1, road.y));
      const vertical = keys.has(roadKeyFor(road.x, road.y - 1)) || keys.has(roadKeyFor(road.x, road.y + 1));
      if (horizontal || !vertical) {
        for (const side of [-1, 1] as const) {
          result.push({
            key: `walk-x-${road.x}-${road.y}-${side}`,
            position: [wx, 0.06, wz + side * edge],
            size: [SCALE, 0.1, width],
            curbPosition: [wx, 0.065, wz + side * (edge + width / 2)],
            curbSize: [SCALE, 0.11, 0.045],
          });
        }
      }
      if (vertical || !horizontal) {
        for (const side of [-1, 1] as const) {
          result.push({
            key: `walk-z-${road.x}-${road.y}-${side}`,
            position: [wx + side * edge, 0.06, wz],
            size: [width, 0.1, SCALE],
            curbPosition: [wx + side * (edge + width / 2), 0.065, wz],
            curbSize: [0.045, 0.11, SCALE],
          });
        }
      }
    }
    return result;
  }, []);

  return (
    <group>
      {segments.map((segment) => (
        <group key={segment.key}>
          <mesh position={segment.position} receiveShadow>
            <boxGeometry args={segment.size} />
            <meshStandardMaterial color="#d6c6a8" roughness={0.95} />
          </mesh>
          <mesh position={segment.curbPosition}>
            <boxGeometry args={segment.curbSize} />
            <meshStandardMaterial color="#8a795f" roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/** Water over low-lying roads, derived from the same level that blocks routing. */
const FloodedRoads = ({ keys }: { readonly keys: readonly string[] }) => (
  <>
    {keys.map((key) => {
      const [x, y] = key.split(',').map(Number);
      if (x === undefined || y === undefined) return null;
      const [wx, wz] = world(x, y);
      return (
        <mesh key={`flood-${key}`} position={[wx, 0.075, wz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[SCALE * 0.96, SCALE * 0.96]} />
          <meshStandardMaterial color="#2f9fd0" transparent opacity={0.72} roughness={0.25} metalness={0.15} />
        </mesh>
      );
    })}
  </>
);

const GREEN_KINDS = new Set<CityBuilding['kind']>(['park', 'forest', 'recreation']);

const KIND_DETAILS: {
  kind: CityBuilding['kind'];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  offset: [number, number, number];
}[] = [
  {
    kind: 'hospital',
    geometry: new THREE.BoxGeometry(0.3, 0.08, 0.05),
    material: new THREE.MeshStandardMaterial({ color: '#ff5d5d', emissive: '#ff4444', emissiveIntensity: 0.6 }),
    offset: [0, 1.75, 0.42],
  },
  {
    kind: 'fire',
    geometry: new THREE.BoxGeometry(0.06, 0.55, 0.06),
    material: new THREE.MeshStandardMaterial({ color: '#d8b25e' }),
    offset: [0.3, 1.05, -0.2],
  },
  {
    kind: 'school',
    geometry: new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6),
    material: new THREE.MeshStandardMaterial({ color: '#c9d2d6' }),
    offset: [-0.3, 1.0, 0.3],
  },
  {
    kind: 'restaurant',
    geometry: new THREE.BoxGeometry(0.5, 0.05, 0.22),
    material: new THREE.MeshStandardMaterial({ color: '#d96f4a' }),
    offset: [0, 0.6, 0.48],
  },
  {
    kind: 'hotel',
    geometry: new THREE.BoxGeometry(0.34, 0.08, 0.04),
    material: new THREE.MeshStandardMaterial({ color: '#f2c46a', emissive: '#f2a65a', emissiveIntensity: 0.5 }),
    offset: [0, 1.85, 0.42],
  },
  {
    kind: 'church',
    geometry: new THREE.ConeGeometry(0.22, 0.85, 4),
    material: new THREE.MeshStandardMaterial({ color: '#8b5e4b', roughness: 0.85 }),
    offset: [0, 1.65, 0],
  },
  {
    kind: 'church',
    geometry: new THREE.BoxGeometry(0.05, 0.32, 0.05),
    material: new THREE.MeshStandardMaterial({ color: '#f2c46a', emissive: '#f2a65a', emissiveIntensity: 0.6 }),
    offset: [0, 2.18, 0],
  },
  {
    kind: 'church',
    geometry: new THREE.BoxGeometry(0.24, 0.05, 0.05),
    material: new THREE.MeshStandardMaterial({ color: '#f2c46a', emissive: '#f2a65a', emissiveIntensity: 0.6 }),
    offset: [0, 2.18, 0],
  },
  {
    kind: 'warehouse',
    geometry: new THREE.BoxGeometry(0.5, 0.16, 0.14),
    material: new THREE.MeshStandardMaterial({ color: '#8f8577' }),
    offset: [0, 0.2, 0.5],
  },
  {
    kind: 'substation',
    geometry: new THREE.CylinderGeometry(0.07, 0.07, 0.22, 8),
    material: new THREE.MeshStandardMaterial({ color: '#9fb2ba', metalness: 0.3, roughness: 0.5 }),
    offset: [0.2, 0.95, 0.2],
  },
  {
    kind: 'market',
    geometry: new THREE.BoxGeometry(0.3, 0.04, 0.24),
    material: new THREE.MeshStandardMaterial({ color: '#e8c46a' }),
    offset: [0, 0.55, 0.42],
  },
  {
    kind: 'ambulance',
    geometry: new THREE.BoxGeometry(0.24, 0.06, 0.04),
    material: new THREE.MeshStandardMaterial({ color: '#ff6b6b', emissive: '#ff4444', emissiveIntensity: 0.5 }),
    offset: [0, 0.92, 0.42],
  },
];

const KindDetails = () => (
  <>
    {KIND_DETAILS.map((detail, index) => (
      <ShapeInstances
        key={`${detail.kind}-${index}`}
        items={CITY.buildings.filter((building) => building.kind === detail.kind)}
        geometry={detail.geometry}
        material={detail.material}
        transform={(building, dummy) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx + detail.offset[0], detail.offset[1], wz + detail.offset[2]);
          dummy.updateMatrix();
        }}
      />
    ))}
  </>
);

/** Reusable hotel banner texture: gold panel, H emblem and HOTEL wordmark. */
const hotelSignTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3a2a12';
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = '#f2c46a';
    ctx.fillRect(4, 4, 248, 72);
    ctx.fillStyle = '#3a2a12';
    ctx.fillRect(12, 12, 54, 56);
    ctx.fillStyle = '#f2c46a';
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', 39, 41);
    ctx.fillStyle = '#3a2a12';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('HOTEL', 78, 43);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const HotelSigns = () => {
  const texture = useMemo(hotelSignTexture, []);
  const hotels = useMemo(() => CITY.buildings.filter((building) => building.kind === 'hotel'), []);
  return (
    <group>
      {hotels.map((building) => {
        const [wx, wz] = world(building.x, building.y);
        const h = BUILDING_PROFILE[building.kind].height;
        return (
          <group key={building.id}>
            <mesh position={[wx, h * 0.62, wz + 0.44]}>
              <planeGeometry args={[0.64, 0.2]} />
              <meshBasicMaterial map={texture} transparent depthTest={false} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[wx + 0.44, h * 0.62, wz]} rotation={[0, Math.PI / 2, 0]}>
              <planeGeometry args={[0.64, 0.2]} />
              <meshBasicMaterial map={texture} transparent depthTest={false} side={THREE.DoubleSide} />
            </mesh>
            <sprite position={[wx, h + 0.7, wz]} scale={[1.1, 0.35, 1]} renderOrder={18}>
              <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
            </sprite>
          </group>
        );
      })}
    </group>
  );
};

const ShapeDetails = () => {
  const groups = useMemo(() => {
    const result: Record<string, CityBuilding[]> = {};
    for (const building of CITY.buildings) {
      if (GREEN_KINDS.has(building.kind)) continue;
      const shape = BUILDING_PROFILE[building.kind].shape;
      (result[shape] ??= []).push(building);
    }
    return result;
  }, []);

  const defs = useMemo(
    () => [
      {
        shape: 'stepped',
        geometry: new THREE.BoxGeometry(0.5, 0.4, 0.5),
        material: new THREE.MeshStandardMaterial({ color: '#9aa7b0', roughness: 0.8 }),
        transform: (building: CityBuilding, dummy: THREE.Object3D) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx, BUILDING_PROFILE[building.kind].height + 0.28, wz);
          dummy.updateMatrix();
        },
      },
      {
        shape: 'tower',
        geometry: new THREE.CylinderGeometry(0.04, 0.06, 0.7, 6),
        material: new THREE.MeshStandardMaterial({ color: '#8fa2aa', emissive: '#7bb7e8', emissiveIntensity: 0.5 }),
        transform: (building: CityBuilding, dummy: THREE.Object3D) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx, BUILDING_PROFILE[building.kind].height + 0.5, wz);
          dummy.updateMatrix();
        },
      },
      {
        shape: 'chimney',
        geometry: new THREE.CylinderGeometry(0.09, 0.12, 0.5, 8),
        material: new THREE.MeshStandardMaterial({ color: '#6c6259', roughness: 0.9 }),
        transform: (building: CityBuilding, dummy: THREE.Object3D) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx - 0.18, BUILDING_PROFILE[building.kind].height + 0.28, wz);
          dummy.updateMatrix();
        },
      },
      {
        shape: 'tank',
        geometry: new THREE.CylinderGeometry(0.22, 0.22, 0.32, 12),
        material: new THREE.MeshStandardMaterial({ color: '#a9c9d1', metalness: 0.2, roughness: 0.5 }),
        transform: (building: CityBuilding, dummy: THREE.Object3D) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx, BUILDING_PROFILE[building.kind].height + 0.28, wz);
          dummy.updateMatrix();
        },
      },
      {
        shape: 'canopy',
        geometry: new THREE.BoxGeometry(0.96, 0.06, 0.3),
        material: new THREE.MeshStandardMaterial({ color: '#e0c08a', roughness: 0.7 }),
        transform: (building: CityBuilding, dummy: THREE.Object3D) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx, 0.5, wz + 0.45);
          dummy.updateMatrix();
        },
      },
      {
        shape: 'dome',
        geometry: new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        material: new THREE.MeshStandardMaterial({ color: '#c9b78f', metalness: 0.15, roughness: 0.6 }),
        transform: (building: CityBuilding, dummy: THREE.Object3D) => {
          const [wx, wz] = world(building.x, building.y);
          dummy.position.set(wx, BUILDING_PROFILE[building.kind].height + 0.1, wz);
          dummy.updateMatrix();
        },
      },
    ],
    [],
  );

  return (
    <>
      {defs.map((def) => (
        <ShapeInstances
          key={def.shape}
          items={groups[def.shape] ?? []}
          geometry={def.geometry}
          material={def.material}
          transform={def.transform}
        />
      ))}
    </>
  );
};

const ShapeInstances = ({
  items,
  geometry,
  material,
  transform,
}: {
  readonly items: readonly CityBuilding[];
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly transform: (building: CityBuilding, dummy: THREE.Object3D) => void;
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    items.forEach((building, index) => {
      transform(building, dummy);
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [items, transform]);
  if (items.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow />;
};

const LANDMARK_KINDS = new Set<CityBuilding['kind']>([
  'hospital',
  'power_station',
  'city_hall',
  'rail_station',
  'tower',
  'water_plant',
  'church',
]);

const InstancedBuildings = ({
  buildings,
  conditions,
  selectedId,
  onSelect,
}: {
  readonly buildings: readonly CityBuilding[];
  readonly conditions: Readonly<Record<string, StructureCondition>>;
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(0.82, 1, 0.82), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.78 }), []);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    buildings.forEach((building, index) => {
      const [wx, wz] = world(building.x, building.y);
      const height = BUILDING_PROFILE[building.kind].height;
      dummy.position.set(wx, height / 2, wz);
      dummy.scale.set(1, height, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      const condition = conditions[`${building.x},${building.y}`];
      color.set(condition === 'damaged' ? '#6b6259' : BUILDING_PROFILE[building.kind].color);
      if (building.id === selectedId) color.lerp(new THREE.Color('#f2a65a'), 0.55);
      if (condition === 'restored') color.lerp(new THREE.Color('#69d6a0'), 0.35);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [buildings, conditions, selectedId]);

  if (buildings.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, buildings.length]}
      castShadow
      receiveShadow
      onClick={(event) => {
        event.stopPropagation();
        const index = event.instanceId;
        if (index !== undefined && buildings[index]) onSelect(buildings[index]!.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    />
  );
};

const IncidentBeacon = ({
  incident,
  selected,
  onSelect,
  tick,
}: {
  readonly incident: ViewIncident;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
  readonly tick: number;
}) => {
  const [wx, wz] = world(incident.tile.x, incident.tile.y);
  const color = incidentColor(incident.severity);
  const covered = incident.committed >= incident.demand;
  const pulse = 1 + Math.sin(tick / 280 + incident.tile.x) * 0.16;
  const ring = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ring.current) ring.current.rotation.z += delta * 0.8;
  });

  return (
    <group
      position={[wx, 0, wz]}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(incident.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.4, 0.52, 32]} />
        <meshBasicMaterial color={covered ? '#69d6a0' : color} transparent opacity={selected ? 0.95 : 0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ring} position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.58, 0.62, 3]} />
        <meshBasicMaterial color={color} transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 1.55, 0]} scale={selected ? pulse * 1.3 : pulse}>
        <sphereGeometry args={[0.22, 16, 16]} />
        <meshStandardMaterial
          color={covered ? '#69d6a0' : color}
          emissive={covered ? '#69d6a0' : color}
          emissiveIntensity={selected ? 1.5 : 0.9}
        />
      </mesh>
      <mesh position={[0, 0.95, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 1.2, 8]} />
        <meshBasicMaterial color={color} transparent opacity={0.6} />
      </mesh>
      <pointLight position={[0, 1.5, 0]} color={color} intensity={selected ? 1.6 : 0.7} distance={3} />
      <mesh position={[0, 2.1, 0]}>
        <boxGeometry args={[0.42, 0.16, 0.02]} />
        <meshBasicMaterial color={covered ? '#69d6a0' : color} transparent opacity={0.85} />
      </mesh>
    </group>
  );
};

const MovingUnit = ({
  unit,
  now,
  selected,
  onSelect,
}: {
  readonly unit: CityUnit;
  readonly now: number;
  readonly selected: boolean;
  readonly onSelect?: ((id: string) => void) | undefined;
}) => {
  const total = Math.max(1, Date.parse(unit.etaAt) - Date.parse(unit.startedAt));
  const progress = Math.min(1, (now - Date.parse(unit.startedAt)) / total);
  const point = pointAlongRoute(unit.route, progress);
  const [wx, wz] = world(point.x, point.y);
  const segment = Math.min(Math.max(0, Math.floor(progress * (unit.route.length - 1))), Math.max(0, unit.route.length - 2));
  const a = unit.route[segment];
  const b = unit.route[segment + 1] ?? a;
  const heading = a && b ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
  const arriving = progress > 0.92;
  return (
    <group
      position={[wx, 0.03, wz]}
      rotation={[0, -heading, 0]}
      onClick={(event) => {
        if (!onSelect) return;
        event.stopPropagation();
        onSelect(unit.id);
      }}
    >
      <VehicleModel
        variant={variantForUnitType(unit.type)}
        emergency={arriving || progress < 0.98}
        stopped={arriving}
        wheelSpeed={arriving ? 0 : 3.2}
      />
      <pointLight position={[0.2, 0.28, 0]} color="#fff0b0" intensity={0.6} distance={1.6} />
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.13, 0]}>
          <ringGeometry args={[0.32, 0.4, 20]} />
          <meshBasicMaterial color="#ffd08a" side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
};



/**
 * Citizens walking between real buildings. Route choice reflects at-risk
 * population and nearby incidents; positions come from the shared simulation.
 */
const Pedestrians = ({
  civilianState,
  incidents,
  blockedRoads,
  max,
  cycleId,
}: {
  readonly civilianState: Readonly<Record<string, { atRisk: number; safety: number }>>;
  readonly incidents: readonly ViewIncident[];
  readonly blockedRoads: ReadonlySet<string>;
  readonly max: number;
  readonly cycleId: string;
}) => {
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const hairRef = useRef<THREE.InstancedMesh>(null);
  const armsRef = useRef<THREE.InstancedMesh>(null);
  const legsRef = useRef<THREE.InstancedMesh>(null);
  const shoesRef = useRef<THREE.InstancedMesh>(null);

  const torsoGeometry = useMemo(() => new THREE.BoxGeometry(0.15, 0.22, 0.1), []);
  const headGeometry = useMemo(() => new THREE.SphereGeometry(0.062, 10, 10), []);
  const hairGeometry = useMemo(() => new THREE.SphereGeometry(0.064, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), []);
  const armGeometry = useMemo(() => new THREE.CylinderGeometry(0.022, 0.022, 0.17, 6), []);
  const legGeometry = useMemo(() => new THREE.BoxGeometry(0.05, 0.13, 0.06), []);
  const shoeGeometry = useMemo(() => new THREE.BoxGeometry(0.06, 0.03, 0.1), []);

  const shirtMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), []);
  const skinMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f0c3a0', roughness: 0.85 }), []);
  const hairMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#33291f', roughness: 0.9 }), []);
  const sleeveMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 }), []);
  const trousersMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b3946', roughness: 0.92 }), []);
  const shoesMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#171d24', roughness: 0.95 }), []);

  const count = Math.max(4, Math.min(max, VISIBLE_PEDESTRIAN_TARGET));
  // Population still shapes which districts pedestrians come from; the visible
  // count is fixed at 27 for readability at Reddit's default zoom.
  const atRisk = Object.values(civilianState).reduce((sum, state) => sum + state.atRisk, 0);
  const blockedKey = useMemo(() => [...blockedRoads].sort().join('|'), [blockedRoads]);
  const incidentKey = useMemo(
    () => incidents.map((incident) => `${incident.district}:${incident.tile.x}:${incident.tile.y}`).join('|'),
    [incidents],
  );
  const routes = useMemo(
    () => createPedestrianRoutes({
      count,
      cycleId,
      blocked: new Set(blockedKey.length > 0 ? blockedKey.split('|') : []),
      incidents: incidents.map((incident) => ({ district: incident.district, tile: incident.tile })),
    }),
    [count, cycleId, blockedKey, incidentKey, atRisk],
  );

  useFrame(() => {
    const torso = torsoRef.current;
    const heads = headRef.current;
    const hair = hairRef.current;
    const arms = armsRef.current;
    const legs = legsRef.current;
    const shoes = shoesRef.current;
    if (!torso || !heads || !hair || !arms || !legs || !shoes) return;
    const poses = pedestrianPosesAt(routes, Date.now());
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const place = (
      mesh: THREE.InstancedMesh,
      index: number,
      wx: number,
      wz: number,
      angle: number,
      lx: number,
      ly: number,
      lz: number,
    ) => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      dummy.position.set(wx + lx * cos - lz * sin, ly, wz + lx * sin + lz * cos);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    };

    for (let i = 0; i < poses.length; i += 1) {
      const pose = poses[i]!;
      const [wx, wz] = world(pose.x, pose.y);
      const angle = pose.orientation;
      const base = pose.activity === 'evacuating' ? 0.09 : 0.07;
      const shirt = pose.activity === 'evacuating' ? '#f2a65a' : pose.color;

      place(torso, i, wx, wz, angle, 0, base + 0.25, 0);
      color.set(shirt);
      torso.setColorAt(i, color);

      place(heads, i, wx, wz, angle, 0, base + 0.44, 0);
      place(hair, i, wx, wz, angle, 0, base + 0.48, 0);

      place(arms, i * 2, wx, wz, angle, -0.1, base + 0.26, 0);
      place(arms, i * 2 + 1, wx, wz, angle, 0.1, base + 0.26, 0);
      color.set(shirt);
      arms.setColorAt(i * 2, color);
      arms.setColorAt(i * 2 + 1, color);

      place(legs, i * 2, wx, wz, angle, -0.04, base + 0.08, 0);
      place(legs, i * 2 + 1, wx, wz, angle, 0.04, base + 0.08, 0);
      place(shoes, i * 2, wx, wz, angle, -0.04, base + 0.015, 0.02);
      place(shoes, i * 2 + 1, wx, wz, angle, 0.04, base + 0.015, 0.02);
    }
    for (const mesh of [torso, heads, hair, arms, legs, shoes]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (torso.instanceColor) torso.instanceColor.needsUpdate = true;
    if (arms.instanceColor) arms.instanceColor.needsUpdate = true;
  });

  if (routes.length === 0) return null;
  return (
    <>
      <instancedMesh ref={torsoRef} args={[torsoGeometry, shirtMaterial, routes.length]} castShadow />
      <instancedMesh ref={headRef} args={[headGeometry, skinMaterial, routes.length]} castShadow />
      <instancedMesh ref={hairRef} args={[hairGeometry, hairMaterial, routes.length]} castShadow />
      <instancedMesh ref={armsRef} args={[armGeometry, sleeveMaterial, routes.length * 2]} castShadow />
      <instancedMesh ref={legsRef} args={[legGeometry, trousersMaterial, routes.length * 2]} castShadow />
      <instancedMesh ref={shoesRef} args={[shoeGeometry, shoesMaterial, routes.length * 2]} />
    </>
  );
};

const PerfMonitor = ({
  onSample,
}: {
  readonly onSample?: ((sample: PerfSample) => void) | undefined;
}) => {
  const { gl } = useThree();
  const accumulator = useRef({ frames: 0, last: 0 });
  useFrame(() => {
    if (!onSample) return;
    const now = performance.now();
    if (accumulator.current.last === 0) accumulator.current.last = now;
    accumulator.current.frames += 1;
    const elapsed = now - accumulator.current.last;
    if (elapsed >= 1000) {
      const info = gl.info as { render: { calls: number; triangles: number } };
      onSample({
        fps: Math.round((accumulator.current.frames * 1000) / elapsed),
        calls: info.render.calls,
        triangles: info.render.triangles,
      });
      accumulator.current = { frames: 0, last: now };
    }
  });
  return null;
};

/** Exposes imperative camera commands so the HUD buttons work in 3D too. */
const CameraController = ({
  controlsRef,
  incidents,
  units,
  size,
  onCameraReady,
  onReset,
}: {
  readonly controlsRef: MutableRefObject<CameraControls | null>;
  readonly incidents: readonly ViewIncident[];
  readonly units: readonly CityUnit[];
  readonly size: { readonly width: number; readonly height: number };
  readonly onCameraReady?: ((controls: CameraControls) => void) | undefined;
  readonly onReset?: (() => void) | undefined;
}) => {
  const { camera, controls } = useThree();
  useEffect(() => {
    const ortho = camera as THREE.OrthographicCamera;
    const apply = () => ortho.updateProjectionMatrix();
    const orbitControls = controls as { target?: THREE.Vector3; update?: () => void } | null | undefined;
    /** Frames the whole city from the home isometric angle. */
    const fit = () => {
      applyCityFit(ortho, size, controls);
    };
    /** Centres on a tile/vehicle while keeping the city on screen. */
    const focus = (x: number, y: number, zoom: number) => {
      const [wx, wz] = world(x, y);
      const center = new THREE.Vector3(wx, 0.4, wz);
      // Keep the angle the player chose by dragging/rotating. Reset is the
      // only command that deliberately returns to the home isometric angle.
      const currentTarget = orbitControls?.target ?? cityCenterPoint();
      const offset = ortho.position.clone().sub(currentTarget);
      ortho.position.copy(center).add(offset);
      ortho.lookAt(center);
      ortho.updateMatrixWorld(true);
      const fitZoom = projectedFitZoom(ortho, size);
      ortho.zoom = Math.max(fitZoom, Math.min(zoom, fitZoom * 8));
      apply();
      if (orbitControls?.target) { orbitControls.target.copy(center); orbitControls.update?.(); }
    };
    /** Orbit around the target by 45° and refit so the city stays on screen. */
    const rotate = (degrees: number) => {
      const target = orbitControls?.target ?? cityCenterPoint();
      const offset = ortho.position.clone().sub(target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(degrees));
      ortho.position.copy(target.clone().add(offset));
      ortho.lookAt(target);
      ortho.updateMatrixWorld(true);
      orbitControls?.update?.();
      ortho.zoom = projectedFitZoom(ortho, size);
      apply();
    };
    const cameraControls: CameraControls = {
      fitCity: fit,
      fillWidth: () => {
        // Centre on the city first; otherwise a panned target leaves a margin
        // on one side even though the zoom is width-limited.
        const target = orbitControls?.target ?? cityCenterPoint();
        const offset = ortho.position.clone().sub(target);
        const center = cityCenterPoint();
        ortho.position.copy(center).add(offset);
        ortho.lookAt(center);
        ortho.updateMatrixWorld(true);
        if (orbitControls?.target) {
          orbitControls.target.copy(center);
          orbitControls.update?.();
        }
        ortho.zoom = projectedWidthZoom(ortho, size);
        apply();
      },
      resetCamera: () => {
        fit();
        onReset?.();
      },
      zoomIn: () => {
        ortho.zoom = Math.min(projectedFitZoom(ortho, size) * 12, ortho.zoom * 1.2);
        apply();
      },
      zoomOut: () => {
        // Never zoom out past "the whole city fits".
        ortho.zoom = Math.max(projectedFitZoom(ortho, size), ortho.zoom / 1.2);
        apply();
      },
      rotateLeft: () => rotate(-45),
      rotateRight: () => rotate(45),
      focusDistrict: (districtId) => {
        const district = DISTRICTS.find((item) => item.id === districtId);
        if (!district) return;
        const center = districtCenter(district.id as DistrictId);
        focus(center.x, center.y, 42);
      },
      focusPoint: (x, y) => {
        // Wide enough to read the incident inside the surrounding city.
        focus(x, y, 40);
      },
      focusIncident: (incidentId) => {
        const incident = incidents.find((item) => item.id === incidentId);
        if (!incident) return;
        focus(incident.tile.x, incident.tile.y, 62);
      },
      focusVehicle: (vehicleId) => {
        const unit = units.find((item) => item.id === vehicleId);
        if (!unit) return;
        const total = Math.max(1, Date.parse(unit.etaAt) - Date.parse(unit.startedAt));
        const progress = Math.min(1, (Date.now() - Date.parse(unit.startedAt)) / total);
        const point = pointAlongRoute(unit.route, progress);
        focus(point.x, point.y, 62);
      },
    };
    controlsRef.current = cameraControls;
    onCameraReady?.(cameraControls);
  }, [camera, controls, controlsRef, incidents, units, size.width, size.height, onCameraReady, onReset]);
  return null;
};

/** Keeps the whole city visible regardless of the Reddit webview size.
 *  Recomputes the REAL projected bounds (terrain + building height) on every
 *  resize and frames them — no hardcoded zoom. */
const CameraFitter = () => {
  const { camera, size, controls } = useThree();
  useEffect(() => {
    const ortho = camera as THREE.OrthographicCamera;
    if (!ortho.isOrthographicCamera) return;
    applyCityFit(ortho, size, controls);
  }, [camera, size.width, size.height, controls]);
  return null;
};

const CameraRig = ({ focus }: { readonly focus?: { readonly x: number; readonly y: number } | null }) => {
  const { camera, controls } = useThree();
  const target = useRef(cityCenterPoint());
  const activeUntil = useRef(0);
  useEffect(() => {
    activeUntil.current = Date.now() + 1800;
  }, [focus?.x, focus?.y]);

  useFrame((_, delta) => {
    if (Date.now() > activeUntil.current) return;
    // Default framing is the CITY CENTRE, never the world origin (a map corner).
    const goal = focus
      ? new THREE.Vector3(...world(focus.x, focus.y), 0.4)
      : cityCenterPoint();
    const orbit = controls as { target?: THREE.Vector3; update?: () => void } | null;
    // Preserve the current orbit angle; only the pan target should move.
    const currentTarget = orbit?.target ?? target.current;
    const offset = camera.position.clone().sub(currentTarget);
    target.current.lerp(goal, Math.min(1, delta * 3));
    camera.position.lerp(
      target.current.clone().add(offset),
      Math.min(1, delta * 2.6),
    );
    if (orbit?.target) {
      orbit.target.copy(target.current);
      orbit.update?.();
    }
  });
  return null;
};

const Rain = ({ count }: { readonly count: number }) => {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      data[i * 3] = ((i * 71) % 100) / 10 - 5;
      data[i * 3 + 1] = 1 + ((i * 29) % 100) / 25;
      data[i * 3 + 2] = ((i * 43) % 100) / 10 - 5;
    }
    return data;
  }, [count]);
  useFrame((_, delta) => {
    if (!ref.current) return;
    const attr = ref.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i += 1) {
      let y = attr.getY(i) - delta * 3.5;
      if (y < 0.1) y += 5;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#bcd8ea" size={0.045} transparent opacity={0.55} depthWrite={false} />
    </points>
  );
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

/** Bakes the district name into a texture so the tag renders inside the WebGL
 *  scene itself (a DOM overlay proved unreliable and can drift from the canvas). */
const districtLabelTexture = (name: string, color: string): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    roundedRect(ctx, 8, 8, 496, 112, 56);
    ctx.fillStyle = 'rgba(6, 14, 24, 0.92)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '700 42px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 256, 66);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/**
 * Focused-district overlay for the 3D city. The 2D map paints district tiles
 * with a 0.3 fill plus a bright outline; at ground level in 3D that reads as
 * nothing, so this version raises the fill, draws the district border and adds
 * a name tag, then clears itself after ten seconds.
 */
const DistrictHighlight = ({ districtId }: { readonly districtId: string | null }) => {
  const [shown, setShown] = useState<string | null>(districtId);

  useEffect(() => {
    setShown(districtId);
    if (!districtId) return;
    const timer = window.setTimeout(() => setShown(null), DISTRICT_HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [districtId]);

  const district = DISTRICTS.find((item) => item.id === shown) ?? null;
  const tiles = useMemo(
    () => (shown ? CITY.tiles.filter((tile) => tile.district === shown) : []),
    [shown],
  );
  const outline = useMemo(() => {
    if (!shown) return [] as [number, number, number][];
    const members = new Set(
      CITY.tiles.filter((tile) => tile.district === shown).map((tile) => `${tile.x},${tile.y}`),
    );
    const points: [number, number, number][] = [];
    const half = SCALE / 2;
    for (const tile of CITY.tiles) {
      if (!members.has(`${tile.x},${tile.y}`)) continue;
      const [wx, wz] = world(tile.x, tile.y);
      const sides: Array<readonly [number, number, number, number, number, number]> = [
        [0, -1, wx - half, wz - half, wx + half, wz - half],
        [0, 1, wx + half, wz + half, wx - half, wz + half],
        [-1, 0, wx - half, wz + half, wx - half, wz - half],
        [1, 0, wx + half, wz - half, wx + half, wz + half],
      ];
      for (const [dx, dy, ax, az, bx, bz] of sides) {
        if (!members.has(`${tile.x + dx},${tile.y + dy}`)) {
          points.push([ax, 0.07, az], [bx, 0.07, bz]);
        }
      }
    }
    return points;
  }, [shown]);

  const label = useMemo(
    () => (district ? districtLabelTexture(district.name, district.color) : null),
    [district],
  );
  useEffect(() => () => label?.dispose(), [label]);

  if (!district || tiles.length === 0) return null;
  const center = districtCenter(district.id as DistrictId);
  const [cx, cz] = world(center.x, center.y);

  return (
    <group>
      {tiles.map((tile) => {
        const [wx, wz] = world(tile.x, tile.y);
        return (
          <mesh
            key={`district-${tile.x}-${tile.y}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[wx, 0.03, wz]}
          >
            <planeGeometry args={[SCALE * 0.98, SCALE * 0.98]} />
            <meshBasicMaterial color={district.color} transparent opacity={0.32} depthWrite={false} />
          </mesh>
        );
      })}
      {outline.length > 0 && (
        <Line points={outline} segments color={district.color} lineWidth={2.5} transparent opacity={0.95} />
      )}
      {label && (
        <sprite position={[cx, 2.2, cz]} scale={[3.4, 0.85, 1]} renderOrder={6}>
          <spriteMaterial map={label} transparent depthWrite={false} depthTest={false} toneMapped={false} />
        </sprite>
      )}
    </group>
  );
};

const CityWorld = ({
  incidents,
  responseScenes = [],
  units,
  selectedIncidentId,
  selectedBuilding,
  onSelectIncident,
  onSelectBuilding,
  weather,
  hour,
  conditions = {},
  focus = null,
  roadStates = {},
  onSelectRoad,
  civilianState = {},
  environment,
  cycleId = 'live',
  selectedUnitId = null,
  onSelectUnit,
  focusedDistrict = null,
  qualityTier = 'high',
  onPerfSample,
  onCameraReady,
  onReset,
  cameraLocked = false,
  cameraControlsRef,
  tick,
  now,
}: City3DProps & {
  readonly tick: number;
  readonly now: number;
  readonly cameraControlsRef: MutableRefObject<CameraControls | null>;
}) => {
  const night = hour < 7 || hour >= 19;
  const wet = weather === 'rain' || weather === 'storm';
  const settings = QUALITY_SETTINGS[qualityTier];
  const { size } = useThree();
  const selectedIncident = incidents.find((incident) => incident.id === selectedIncidentId);
  const route = selectedIncident ? findRoute(DEPOT, selectedIncident.tile) : [];
  const routePoints: [number, number, number][] = route.map((point) => {
    const [wx, wz] = world(point.x, point.y);
    return [wx, 0.24, wz];
  });
  const blockedRoads = useMemo(
    () =>
      new Set([
        ...Object.entries(roadStates)
          .filter(([, state]) => state.blocked)
          .map(([key]) => key),
        ...(environment?.floodedRoadKeys ?? []),
      ]),
    [roadStates, environment],
  );

  return (
    <>
      <color attach="background" args={[night ? '#0a1220' : '#1a3040']} />
      <fog attach="fog" args={[night ? '#0a1220' : '#1a3040', 34, 70]} />
      <CameraFitter />
      <CameraController
        controlsRef={cameraControlsRef}
        incidents={incidents}
        units={units}
        size={size}
        onCameraReady={onCameraReady}
        onReset={onReset}
      />
      <CameraRig focus={focus} />
      <PerfMonitor onSample={onPerfSample} />
      <Pedestrians
        civilianState={civilianState}
        incidents={incidents}
        blockedRoads={blockedRoads}
        max={Math.max(settings.civilians, VISIBLE_PEDESTRIAN_TARGET)}
        cycleId={cycleId}
      />
      <DistrictHighlight districtId={focusedDistrict} />
      {routePoints.length > 1 && (
        <Line
          points={routePoints}
          color="#ffd08a"
          lineWidth={2.5}
          dashed
          dashSize={0.25}
          gapSize={0.15}
          transparent
          opacity={0.9}
        />
      )}
      <ambientLight intensity={night ? 0.55 : 1.05} />
      <hemisphereLight args={[night ? '#5878a8' : '#cfe6ff', '#2d3b36', 0.55]} />
      <directionalLight
        position={[9, 15, 7]}
        intensity={night ? 0.6 : 1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        color={night ? '#9fb6d8' : '#fff0d6'}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[groundPlane().cx, -0.08, groundPlane().cz]}>
        <planeGeometry args={[groundPlane().width, groundPlane().depth]} />
        <meshStandardMaterial color={night ? '#1c2b35' : '#3d6049'} roughness={1} />
      </mesh>
      {CITY.tiles.map((tile) => {
        const [wx, wz] = world(tile.x, tile.y);
        if (tile.terrain === 'park' || tile.terrain === 'plaza') {
          return (
            <mesh
              key={`terrain-${tile.x}-${tile.y}`}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[wx, 0.008, wz]}
              receiveShadow
            >
              <planeGeometry args={[SCALE * 0.99, SCALE * 0.99]} />
              <meshStandardMaterial
                color={tile.terrain === 'park' ? '#4f8a5b' : '#b9ae98'}
                roughness={0.95}
              />
            </mesh>
          );
        }
        if (tile.terrain === 'water' || (wet && tile.terrain === 'road')) {
          return (
            <mesh key={`water-${tile.x}-${tile.y}`} rotation={[-Math.PI / 2, 0, 0]} position={[wx, wet ? 0.05 : 0.01, wz]}>
              <planeGeometry args={[SCALE * 0.99, SCALE * 0.99]} />
              <meshStandardMaterial
                color={wet ? '#3b7fa3' : '#2f6d8d'}
                transparent
                opacity={wet ? 0.8 : 0.95}
                metalness={0.35}
                roughness={0.2}
              />
            </mesh>
          );
        }
        if (tile.terrain !== 'road') return null;
        return (
          <group
            key={`road-${tile.x}-${tile.y}`}
            position={[wx, 0.02, wz]}
            onClick={(event) => {
              if (!onSelectRoad) return;
              event.stopPropagation();
              onSelectRoad(`${tile.x},${tile.y}`);
            }}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[SCALE, SCALE]} />
              <meshStandardMaterial
                color={roadStates[`${tile.x},${tile.y}`]?.blocked ? '#a55252' : '#767f88'}
                roughness={1}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
              <planeGeometry args={[0.05, 0.44]} />
              <meshBasicMaterial color="#e8d9a3" transparent opacity={0.7} />
            </mesh>
            {tile.x % 4 === 0 && tile.y % 4 === 0 && (
              <group>
                {[-0.32, -0.16, 0, 0.16, 0.32].map((offset) => (
                  <mesh key={`cw-${offset}`} rotation={[-Math.PI / 2, 0, 0]} position={[offset, 0.009, 0.42]}>
                    <planeGeometry args={[0.06, 0.18]} />
                    <meshBasicMaterial color="#f1e9d2" transparent opacity={0.85} />
                  </mesh>
                ))}
                <mesh position={[0.42, 0.28, 0.42]}>
                  <cylinderGeometry args={[0.018, 0.018, 0.56, 6]} />
                  <meshStandardMaterial color="#3c4750" />
                </mesh>
                <mesh position={[0.42, 0.58, 0.42]}>
                  <sphereGeometry args={[0.06, 8, 8]} />
                  <meshStandardMaterial color="#f2b84b" emissive="#f2a65a" emissiveIntensity={0.8} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}
      <Sidewalks />
      <Trees max={settings.trees} />
      <ShapeDetails />
      <KindDetails />
      <Roofs />
      <Windows night={night} />
      <AmbientTraffic
        blockedRoads={blockedRoads}
        max={Math.max(4, VISIBLE_VEHICLE_TARGET - units.length)}
        cycleId={cycleId}
        wet={wet}
        waterLevel={environment?.waterLevel ?? 16}
      />
      <WaterRipples wet={wet} />
      <FloodedRoads keys={environment?.floodedRoadKeys ?? []} />
      {CITY.tiles.filter((tile) => tile.terrain === 'bridge').map((tile) => {
        const [wx, wz] = world(tile.x, tile.y);
        return (
          <group key={`bridge-${tile.x}-${tile.y}`} position={[wx, 0.16, wz]}>
            <mesh castShadow receiveShadow><boxGeometry args={[SCALE, 0.12, SCALE * 1.05]} /><meshStandardMaterial color="#98a4ad" roughness={0.8} /></mesh>
            {[-0.45, 0.45].map((offset) => (
              <mesh key={offset} position={[offset, 0.12, 0]}>
                <boxGeometry args={[0.05, 0.18, SCALE]} />
                <meshStandardMaterial color="#c2ccd2" />
              </mesh>
            ))}
          </group>
        );
      })}
      <InstancedBuildings
        buildings={CITY.buildings.filter(
          (building) => !LANDMARK_KINDS.has(building.kind) && !GREEN_KINDS.has(building.kind),
        )}
        conditions={conditions}
        selectedId={selectedBuilding}
        onSelect={onSelectBuilding}
      />
      {CITY.buildings.filter((building) => LANDMARK_KINDS.has(building.kind)).map((building) => (
        <Building
          key={building.id}
          tile={building}
          night={night}
          smokeEnabled={settings.smoke}
          selected={building.id === selectedBuilding}
          condition={conditions[`${building.x},${building.y}`]}
          onSelect={onSelectBuilding}
        />
      ))}
      <HotelSigns />
      <IncidentVisuals3D
        incidents={incidents}
        smokeEnabled={settings.smoke}
        floodedRoadKeys={environment?.floodedRoadKeys ?? []}
        responseScenes={responseScenes}
      />
      {incidents.map((incident) => (
        <IncidentBeacon
          key={incident.id}
          incident={incident}
          selected={incident.id === selectedIncidentId}
          onSelect={onSelectIncident}
          tick={tick}
        />
      ))}
      {units.map((unit) => (
        <MovingUnit
          key={unit.id}
          unit={unit}
          now={now}
          selected={unit.id === selectedUnitId}
          onSelect={onSelectUnit}
        />
      ))}
      {wet && <Rain count={settings.rain} />}
      <OrbitControls
        makeDefault
        enableRotate
        enablePan={!cameraLocked}
        enableZoom
        minZoom={2}
        maxZoom={400}
        maxDistance={60}
        minPolarAngle={0.2}
        maxPolarAngle={Math.PI / 2.1}
        mouseButtons={{
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }}
        touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      />
    </>
  );
};

export const supportsWebGL = (): boolean => {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
};

export const City3D = (props: City3DProps) => {
  const {
    onWebGLFailure,
    qualityTier = 'high',
    onPerfSample,
    onCameraReady,
    cameraLocked = false,
  } = props;
  const settings = QUALITY_SETTINGS[qualityTier];
  const cameraControlsRef = useRef<CameraControls | null>(null);
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setTick((value) => value + 250);
      setNow(Date.now());
    }, 250);
    return () => window.clearInterval(timer);
  }, []);
  const camera = useMemo(
    () => ({ position: [17, 19, 17] as [number, number, number], zoom: 34 }),
    [],
  );

  return (
    <div className="city3d-frame">
      <Canvas
        orthographic
        camera={camera}
        shadows={{ enabled: settings.shadows, type: THREE.PCFShadowMap }}
        dpr={[1, settings.dprMax]}
        gl={{ antialias: true }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            onWebGLFailure?.();
          });
        }}
      >
        <CityWorld
          {...props}
          qualityTier={qualityTier}
          onPerfSample={onPerfSample}
          onCameraReady={onCameraReady}
          cameraControlsRef={cameraControlsRef}
          tick={tick}
          now={now}
        />
      </Canvas>
      <div className="city3d-hint">
        {cameraLocked
          ? 'Camera locked · scroll to zoom · click a building or incident beacon'
          : 'Drag to rotate · right-drag to pan · scroll to zoom · click a building or incident beacon'}
      </div>
      <div className="map-controls map-controls--top" role="group" aria-label="Camera controls">
        <button className="map-control" aria-label="Fit entire city" title="Fit the whole city in view" onClick={() => cameraControlsRef.current?.fitCity()}>⤢</button>
        <button className="map-control" aria-label="Fill panel width" title="Fill the panel width" onClick={() => cameraControlsRef.current?.fillWidth()} style={{ fontWeight: 800, fontSize: 10 }}>↔</button>
        <button className="map-control" aria-label="Reset camera and clear focus" title="Reset view to home and clear district / incident / unit focus" onClick={() => cameraControlsRef.current?.resetCamera()}>⟲</button>
        <button className="map-control" aria-label="Rotate city left" title="Rotate left 45°" onClick={() => cameraControlsRef.current?.rotateLeft()} style={{ fontWeight: 800, fontSize: 12 }}>↺</button>
        <button className="map-control" aria-label="Rotate city right" title="Rotate right 45°" onClick={() => cameraControlsRef.current?.rotateRight()} style={{ fontWeight: 800, fontSize: 12 }}>↻</button>
        <button className="map-control" aria-label="Zoom in" title="Zoom in" onClick={() => cameraControlsRef.current?.zoomIn()}>+</button>
        <button className="map-control" aria-label="Zoom out" title="Zoom out" onClick={() => cameraControlsRef.current?.zoomOut()}>−</button>
      </div>
    </div>
  );
};
