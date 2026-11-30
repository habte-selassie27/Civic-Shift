import * as THREE from 'three';

/** Shared low-poly materials for the four city vehicle families. */
const material = (color: string, roughness = 0.78, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const M = {
  yellow: material('#F5B91E'),
  yellowLight: material('#FFD84A'),
  yellowDark: material('#C98712'),
  white: material('#F4F4F0'),
  red: material('#D92727'),
  redDark: material('#982020'),
  blue: material('#087F9F'),
  blueLight: material('#20B6D0'),
  glass: material('#263746', 0.28, 0.12),
  glassBlue: material('#173B58', 0.24, 0.1),
  black: material('#17191D'),
  rubber: material('#202328'),
  hub: material('#858B91', 0.38, 0.45),
  silver: material('#B9C1C7', 0.35, 0.55),
  headlight: material('#FFF2B5', 0.25),
  amber: material('#FF9B21'),
  blueLamp: material('#248BFF'),
  redLamp: material('#FF3434'),
  ladder: material('#B9BEC4', 0.42, 0.55),
  medical: material('#D51E2B'),
};

type Vec3 = readonly [number, number, number];

function addMesh(
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  parent: THREE.Group,
  position: Vec3 = [0, 0, 0],
  rotation: Vec3 = [0, 0, 0],
): THREE.Mesh {
  const object = new THREE.Mesh(geometry, mat);
  object.position.set(...position);
  object.rotation.set(...rotation);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function box(
  parent: THREE.Group,
  size: Vec3,
  position: Vec3,
  mat: THREE.Material,
  rotation: Vec3 = [0, 0, 0],
): THREE.Mesh {
  return addMesh(new THREE.BoxGeometry(...size), mat, parent, position, rotation);
}

function cylinder(
  parent: THREE.Group,
  radius: number,
  depth: number,
  position: Vec3,
  mat: THREE.Material,
  segments = 12,
  rotation: Vec3 = [Math.PI / 2, 0, 0],
): THREE.Mesh {
  return addMesh(
    new THREE.CylinderGeometry(radius, radius, depth, segments),
    mat,
    parent,
    position,
    rotation,
  );
}

function wheel(parent: THREE.Group, x: number, z: number, radius = 0.39, width = 0.22): void {
  const y = radius * 0.82;
  const tire = cylinder(parent, radius, width, [x, y, z], M.rubber, 12);
  const hub = cylinder(parent, radius * 0.53, width + 0.012, [x, y, z], M.hub, 10);
  cylinder(parent, radius * 0.19, width + 0.025, [x, y, z], M.black, 8);
  tire.userData.wheel = true;
  hub.userData.wheel = true;
}

function addWheels(parent: THREE.Group, positions: readonly number[], radius: number, width: number, zOffset: number): void {
  for (const x of positions) {
    wheel(parent, x, zOffset, radius, width);
    wheel(parent, x, -zOffset, radius, width);
  }
}

function sideWindow(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  mat: THREE.Material = M.glass,
  angle = 0,
): THREE.Mesh {
  return box(parent, [w, h, 0.035], [x, y, z], mat, [0, 0, angle]);
}

function roofBeacon(parent: THREE.Group, x: number, y: number, z: number, lamp: THREE.Material): void {
  box(parent, [0.22, 0.12, 0.19], [x, y, z], M.silver);
  const bulb = addMesh(new THREE.SphereGeometry(0.085, 8, 6), lamp, parent, [x, y + 0.105, z]);
  bulb.userData.beacon = true;
}

/** 1. Civilian car / taxi. */
export function createCivilianCar(): THREE.Group {
  const car = new THREE.Group();
  box(car, [3.05, 0.58, 1.42], [-0.02, 0.78, 0], M.yellow);
  box(car, [1.12, 0.23, 1.40], [1.02, 1.03, 0], M.yellowLight);
  box(car, [0.78, 0.22, 1.40], [-1.12, 1.02, 0], M.yellow);

  const cabin = new THREE.Group();
  box(cabin, [1.68, 0.78, 1.18], [-0.13, 1.48, 0], M.yellowLight);
  box(cabin, [1.42, 0.10, 1.22], [-0.13, 1.90, 0], M.yellow);
  box(cabin, [0.055, 0.60, 1.12], [0.69, 1.48, 0], M.glass, [0, 0, -0.34]);
  box(cabin, [0.055, 0.58, 1.12], [-0.94, 1.47, 0], M.glass, [0, 0, 0.34]);
  for (const z of [-0.603, 0.603]) {
    sideWindow(cabin, -0.48, 1.51, z, 0.72, 0.55);
    sideWindow(cabin, 0.25, 1.51, z, 0.58, 0.55);
    box(cabin, [0.055, 0.65, 0.07], [-0.08, 1.50, z], M.yellowDark);
    box(cabin, [0.07, 0.65, 0.07], [0.69, 1.49, z], M.yellow);
  }
  car.add(cabin);

  box(car, [0.15, 0.18, 1.28], [1.57, 0.55, 0], M.yellowDark);
  box(car, [0.035, 0.25, 0.55], [1.64, 0.78, 0], M.black);
  box(car, [0.08, 0.17, 0.30], [1.64, 0.91, 0.49], M.headlight);
  box(car, [0.08, 0.17, 0.30], [1.64, 0.91, -0.49], M.headlight);
  box(car, [0.10, 0.13, 1.15], [-1.58, 0.58, 0], M.yellowDark);
  box(car, [0.52, 0.16, 0.32], [-0.10, 2.05, 0], M.yellowDark);
  const taxiSign = box(car, [0.42, 0.15, 0.26], [-0.10, 2.15, 0], M.amber);
  taxiSign.userData.beacon = true;
  addWheels(car, [-1.02, 1.02], 0.40, 0.24, 0.72);
  for (const z of [-0.73, 0.73]) {
    box(car, [0.19, 0.045, 0.035], [-0.05, 1.02, z], M.yellowDark);
    box(car, [0.16, 0.12, 0.12], [0.58, 1.40, z], M.yellowDark);
  }
  return car;
}

/** 2. Ambulance. */
export function createAmbulance(): THREE.Group {
  const ambulance = new THREE.Group();
  box(ambulance, [3.55, 0.58, 1.42], [-0.02, 0.72, 0], M.white);
  box(ambulance, [2.45, 1.52, 1.40], [-0.48, 1.72, 0], M.white);
  box(ambulance, [1.12, 0.78, 1.38], [1.18, 1.18, 0], M.white);
  box(ambulance, [0.08, 0.12, 1.43], [1.68, 0.72, 0], M.white);
  box(ambulance, [0.045, 0.57, 1.17], [1.52, 1.42, 0], M.glass, [0, 0, -0.24]);
  for (const z of [-0.715, 0.715]) {
    sideWindow(ambulance, 1.17, 1.43, z, 0.48, 0.48);
    sideWindow(ambulance, -0.55, 1.92, z, 1.18, 0.82, M.glassBlue);
    sideWindow(ambulance, -1.34, 1.92, z, 0.34, 0.82, M.glassBlue);
    box(ambulance, [2.42, 0.16, 0.025], [-0.48, 1.04, z * 1.015], M.red);
    box(ambulance, [0.18, 0.12, 0.025], [1.17, 0.93, z * 1.02], M.red);
    box(ambulance, [0.15, 0.035, 0.035], [-0.75, 1.34, z * 1.02], M.silver);
  }
  box(ambulance, [0.08, 0.18, 1.40], [1.73, 0.57, 0], M.red);
  box(ambulance, [0.035, 0.24, 0.50], [1.79, 0.82, 0], M.silver);
  box(ambulance, [0.72, 0.10, 0.30], [0.86, 2.54, 0], M.black);
  roofBeacon(ambulance, 0.61, 2.61, -0.12, M.redLamp);
  roofBeacon(ambulance, 0.61, 2.61, 0.12, M.blueLamp);
  for (const z of [-0.73, 0.73]) {
    box(ambulance, [0.15, 0.58, 0.035], [-0.54, 1.91, z], M.medical);
    box(ambulance, [0.58, 0.15, 0.035], [-0.54, 1.91, z], M.medical);
    box(ambulance, [0.60, 0.17, 0.035], [-1.25, 1.42, z], M.red);
  }
  box(ambulance, [0.72, 0.08, 0.55], [-0.55, 2.53, 0], M.silver);
  box(ambulance, [0.52, 0.035, 0.38], [-0.55, 2.59, 0], M.white);
  addWheels(ambulance, [-1.15, 1.20], 0.39, 0.25, 0.73);
  box(ambulance, [0.035, 1.10, 0.56], [-1.73, 1.65, 0], M.white);
  box(ambulance, [0.04, 0.12, 0.22], [-1.76, 2.17, -0.32], M.red);
  box(ambulance, [0.04, 0.12, 0.22], [-1.76, 2.17, 0.32], M.red);
  return ambulance;
}

/** 3. Fire truck. */
export function createFireTruck(): THREE.Group {
  const truck = new THREE.Group();
  box(truck, [4.25, 0.62, 1.48], [-0.05, 0.72, 0], M.red);
  box(truck, [4.15, 0.16, 1.52], [-0.05, 0.42, 0], M.black);
  box(truck, [1.30, 1.10, 1.42], [1.20, 1.40, 0], M.red);
  box(truck, [0.055, 0.67, 1.17], [1.87, 1.48, 0], M.glass, [0, 0, -0.25]);
  for (const z of [-0.73, 0.73]) {
    sideWindow(truck, 1.20, 1.58, z, 0.72, 0.55, M.glass, -0.05);
    box(truck, [0.09, 0.12, 0.08], [0.79, 1.37, z], M.redDark);
  }
  box(truck, [1.18, 0.12, 1.48], [1.16, 2.00, 0], M.red);
  box(truck, [0.13, 0.14, 1.50], [1.92, 0.78, 0], M.white);
  box(truck, [0.04, 0.24, 0.54], [1.98, 1.00, 0], M.headlight);
  box(truck, [2.62, 1.10, 1.43], [-0.72, 1.48, 0], M.red);
  for (const z of [-0.73, 0.73]) {
    for (const x of [-1.62, -0.83, -0.05]) {
      box(truck, [0.62, 0.68, 0.035], [x, 1.47, z], M.redDark);
      box(truck, [0.52, 0.53, 0.045], [x, 1.47, z * 1.015], M.silver);
      box(truck, [0.42, 0.045, 0.05], [x, 1.70, z * 1.02], M.black);
      box(truck, [0.16, 0.06, 0.05], [x, 1.18, z * 1.02], M.black);
    }
  }
  box(truck, [0.18, 0.20, 1.50], [2.02, 0.55, 0], M.white);
  box(truck, [0.10, 0.10, 0.34], [1.96, 1.05, 0.49], M.redLamp);
  box(truck, [0.10, 0.10, 0.34], [1.96, 1.05, -0.49], M.redLamp);
  roofBeacon(truck, 1.00, 2.14, -0.36, M.redLamp);
  roofBeacon(truck, 1.00, 2.14, 0.36, M.blueLamp);
  for (const z of [-0.28, 0.28]) {
    box(truck, [2.75, 0.09, 0.09], [-0.65, 2.18, z], M.ladder);
    box(truck, [2.75, 0.09, 0.09], [-0.65, 2.30, z], M.ladder);
  }
  for (let x = -1.95; x < 0.75; x += 0.22) {
    box(truck, [0.07, 0.20, 0.66], [x, 2.24, 0], M.ladder);
  }
  cylinder(truck, 0.27, 0.15, [-0.65, 1.65, 0.79], M.black);
  cylinder(truck, 0.18, 0.17, [-0.65, 1.65, 0.88], M.red);
  box(truck, [1.55, 0.08, 0.12], [-0.55, 2.02, -0.40], M.silver);
  addWheels(truck, [-1.55, 1.45], 0.38, 0.27, 0.76);
  box(truck, [0.16, 0.16, 1.50], [-2.22, 0.56, 0], M.silver);
  for (const z of [-0.77, 0.77]) {
    box(truck, [2.65, 0.10, 0.025], [-0.70, 0.91, z], M.white);
  }
  return truck;
}

/** 4. Utility / delivery van. */
export function createUtilityVan(): THREE.Group {
  const van = new THREE.Group();
  box(van, [3.50, 0.62, 1.48], [-0.02, 0.72, 0], M.blue);
  box(van, [2.20, 1.72, 1.45], [-0.70, 1.86, 0], M.blue);
  box(van, [1.20, 1.02, 1.44], [1.23, 1.40, 0], M.blue);
  box(van, [0.055, 0.70, 1.22], [1.77, 1.53, 0], M.glass, [0, 0, -0.24]);
  box(van, [1.18, 0.12, 1.49], [1.18, 1.98, 0], M.blueLight);
  for (let z = -0.57; z <= 0.58; z += 0.19) {
    box(van, [2.02, 0.025, 0.035], [-0.70, 2.76, z], M.silver);
  }
  for (const z of [-0.75, 0.75]) {
    sideWindow(van, 1.19, 1.60, z, 0.55, 0.53, M.glass, -0.04);
    box(van, [0.06, 0.65, 0.06], [0.82, 1.50, z], M.blue);
    box(van, [2.15, 0.055, 0.035], [-0.68, 1.23, z * 1.015], M.silver);
    box(van, [0.035, 1.20, 0.025], [-0.85, 1.82, z * 1.02], M.blueLight);
    box(van, [0.16, 0.045, 0.035], [-0.30, 1.50, z * 1.02], M.silver);
    box(van, [0.20, 0.07, 0.07], [1.34, 1.72, z * 1.10], M.black);
    box(van, [0.18, 0.25, 0.12], [1.34, 1.83, z * 1.13], M.blue);
  }
  box(van, [0.12, 0.22, 1.36], [1.88, 0.68, 0], M.black);
  box(van, [0.035, 0.25, 0.52], [1.95, 0.92, 0], M.silver);
  box(van, [0.045, 0.16, 0.27], [1.96, 1.00, 0.52], M.headlight);
  box(van, [0.045, 0.16, 0.27], [1.96, 1.00, -0.52], M.headlight);
  box(van, [0.12, 0.16, 1.50], [1.92, 0.50, 0], M.black);
  box(van, [0.06, 0.035, 0.48], [1.80, 1.25, 0.28], M.black);
  box(van, [0.06, 0.035, 0.48], [1.80, 1.25, -0.28], M.black);
  addWheels(van, [-1.30, 1.20], 0.39, 0.27, 0.76);
  box(van, [0.035, 1.40, 0.65], [-1.83, 1.76, 0], M.blueLight);
  box(van, [0.06, 0.32, 0.12], [-1.86, 0.86, 0.59], M.redLamp);
  box(van, [0.06, 0.32, 0.12], [-1.86, 0.86, -0.59], M.redLamp);
  return van;
}

export type VehicleFamily = 'car' | 'ambulance' | 'fire' | 'utility';

export const familyForVariant = (
  variant: 'compact' | 'sedan' | 'suv' | 'taxi' | 'van' | 'cargo' | 'bus' | 'ambulance' | 'fire' | 'police' | 'utility' | 'tanker' | 'garbage',
): VehicleFamily => {
  if (variant === 'ambulance') return 'ambulance';
  if (variant === 'fire') return 'fire';
  if (variant === 'compact' || variant === 'sedan' || variant === 'suv' || variant === 'taxi' || variant === 'police') return 'car';
  return 'utility';
};

export const createVehicleMesh = (family: VehicleFamily): THREE.Group => {
  switch (family) {
    case 'ambulance': return createAmbulance();
    case 'fire': return createFireTruck();
    case 'utility': return createUtilityVan();
    default: return createCivilianCar();
  }
};

/** Body panels: the only parts a per-vehicle paint colour is allowed to tint. */
export const PAINT_MATERIALS: ReadonlySet<THREE.Material> = new Set<THREE.Material>([
  M.yellow,
  M.yellowLight,
  M.yellowDark,
  M.white,
  M.red,
  M.redDark,
  M.blue,
  M.blueLight,
]);

/** Dominant panel material per family — the reference shade paint ratios use. */
export const PAINT_BASE: Record<VehicleFamily, THREE.MeshStandardMaterial> = {
  car: M.yellow,
  ambulance: M.white,
  fire: M.red,
  utility: M.blue,
};
