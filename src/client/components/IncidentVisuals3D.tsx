/**
 * Shared 3D incident visuals. Consumes the same `visualForIncident` model as
 * the SVG map so both renderers show the same event, location and intensity.
 *
 * The effects are built from layered primitives rather than flat markers:
 * flames have cores, embers, heat glow and flickering light; water has depth,
 * foam, ripples and flow; structural damage has branching cracks, dust and
 * tilted supports; fire incidents gain hazard perimeters and responding engines.
 */

import { createContext, useContext, useEffect, useMemo, useRef, type ReactElement } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { CITY, buildingAt } from '../../shared/city';
import { DISTRICT_LABELS } from '../../shared/constants';
import type { ViewIncident } from '../../shared/api';
import {
  BESPOKE_INCIDENT_KINDS,
  INCIDENT_PRESETS,
  visualForIncident,
  type IncidentVisualKind,
  type IncidentRecipe,
} from '../../shared/world/incidentVisuals';
import { CREW_WALK_MS, responseStatusText, type ResponseCrew, type ResponseScene, type ResponseTemplate } from '../../shared/world/response';
import type { UnitType } from '../../shared/types';
import { world } from './city3d/space';
import { buildingForm } from '../../shared/world/buildingForm';


/** Effects are deliberately oversized so an incident reads from a city-wide view. */
const EXAGGERATE = 1.3;

/** Incidents that sit at a map edge or behind buildings need a bigger on-world
 * footprint before they read from the full-city camera. */
const PROMINENT_KINDS = new Set([
  'bridge-pier-scour',
  'storm-drain-blockage',
  'basement-flooding',
  'tunnel-seepage',
  'warehouse-fire',
]);
const scaleFor = (kind: IncidentVisualKind): number =>
  PROMINENT_KINDS.has(kind) ? 2.1 : EXAGGERATE;

const ALERT_COLORS: Record<string, string> = {
  low: '#7bb7e8',
  moderate: '#69c99a',
  high: '#e8c46a',
  critical: '#f07878',
};

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1)}…`;

const roundRect = (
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

const incidentLabelTexture = (title: string, subtitle: string, color: string): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    roundRect(ctx, 6, 6, 500, 116, 14);
    ctx.fillStyle = 'rgba(8, 16, 24, 0.94)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(6, 6, 14, 116);
    ctx.font = '700 34px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(title, 34, 44);
    ctx.font = '22px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = '#c9d6dc';
    ctx.fillText(subtitle, 34, 88);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/** Vertical beacon that stays above rooftops so an edge incident can be
 * located from the full-city camera even when its ground effect is occluded. */
const AttentionBeacon = ({ color, height }: {
  readonly color: string;
  readonly height: number;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.rotation.y += 0.012;
    const pulse = 1 + Math.sin(clock.elapsedTime * 3.2) * 0.12;
    ref.current.scale.set(pulse, 1, pulse);
  });
  return (
    <group ref={ref}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <ringGeometry args={[0.66, 0.84, 40]} />
        <meshBasicMaterial depthTest={false} color={color} transparent opacity={0.6} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[0.07, 0.1, height, 8]} />
        <meshBasicMaterial depthTest={false} color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh position={[0, height, 0]}>
        <octahedronGeometry args={[0.28, 0]} />
        <meshStandardMaterial depthTest={false} color={color} emissive={color} emissiveIntensity={1.5} />
      </mesh>
    </group>
  );
};

const LABEL_SCALE: [number, number, number] = [3.6, 0.9, 1];

/** Labels register here so LabelLayout can keep them from overlapping on screen. */
type LabelEntry = { readonly sprite: THREE.Sprite; readonly baseY: number; readonly priority: number };
const LabelRegistry = createContext<Map<string, LabelEntry> | null>(null);

const IncidentLabel = ({ id, priority, title, subtitle, color, position }: {
  readonly id: string;
  readonly priority: number;
  readonly title: string;
  readonly subtitle: string;
  readonly color: string;
  readonly position: [number, number, number];
}) => {
  const texture = useMemo(
    () => incidentLabelTexture(title, subtitle, color),
    [title, subtitle, color],
  );
  // The response status rewrites the subtitle every second; free each old texture.
  useEffect(() => () => texture.dispose(), [texture]);
  const ref = useRef<THREE.Sprite>(null);
  const registry = useContext(LabelRegistry);
  const baseY = position[1];
  useEffect(() => {
    const sprite = ref.current;
    if (!registry || !sprite) return undefined;
    registry.set(id, { sprite, baseY, priority });
    return () => { registry.delete(id); };
  }, [registry, id, baseY, priority]);
  return (
    <sprite ref={ref} position={position} scale={LABEL_SCALE} renderOrder={20}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
};

/**
 * Keeps incident labels readable: a few times a second, project every label
 * to the screen and lift any that overlaps one already placed, until it is
 * clear. Higher-priority (more severe) labels keep their spot.
 */
const LabelLayout = ({ registry }: { readonly registry: Map<string, LabelEntry> }) => {
  const { camera, size } = useThree();
  const frame = useRef(0);
  const point = useMemo(() => new THREE.Vector3(), []);
  const above = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    frame.current += 1;
    if (frame.current % 6 !== 0 || registry.size < 2) return;
    const toScreen = (v: THREE.Vector3): { x: number; y: number } => {
      v.project(camera);
      return { x: (v.x + 1) * size.width / 2, y: (1 - v.y) * size.height / 2 };
    };
    const entries = [...registry.values()].map((entry) => {
      entry.sprite.position.y = entry.baseY;
      entry.sprite.updateMatrixWorld(true);
      point.setFromMatrixPosition(entry.sprite.matrixWorld);
      above.copy(point).add(new THREE.Vector3(0, 1, 0));
      const base = toScreen(point.clone());
      const up = toScreen(above.clone());
      // Pixels per world unit, from how big the sprite and one unit of height project.
      const corner = toScreen(point.clone().add(new THREE.Vector3(0, LABEL_SCALE[1] / 2, 0)));
      const perUnitY = Math.max(1e-3, base.y - up.y);
      const scale = camera instanceof THREE.OrthographicCamera
        ? camera.zoom * size.height / Math.max(1e-3, camera.top - camera.bottom)
        : Math.max(1e-3, (base.y - corner.y) * 2 / LABEL_SCALE[1]);
      return { entry, base, perUnitY, w: LABEL_SCALE[0] * scale, h: LABEL_SCALE[1] * scale };
    });
    entries.sort((a, b) => b.entry.priority - a.entry.priority || b.base.y - a.base.y);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const item of entries) {
      let y = item.base.y;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const hit = placed.find((rect) => Math.abs(rect.x - item.base.x) < (rect.w + item.w) / 2 && Math.abs(rect.y - y) < (rect.h + item.h) / 2 + 2);
        if (!hit) break;
        y = hit.y - (hit.h + item.h) / 2 - 3;
      }
      placed.push({ x: item.base.x, y, w: item.w, h: item.h });
      item.entry.sprite.position.y = item.entry.baseY + (item.base.y - y) / item.perUnitY;
    }
  });
  return null;
};

type Props = {
  readonly incidents: readonly ViewIncident[];
  readonly smokeEnabled: boolean;
  readonly floodedRoadKeys: readonly string[];
  readonly responseScenes?: readonly ResponseScene[];
};

const Flames = ({ position, scale = 1, count = 4 }: {
  readonly position: [number, number, number];
  readonly scale?: number;
  readonly count?: number;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const phase = clock.elapsedTime * 2.6 + index * 1.7;
      child.scale.set(
        1 + Math.sin(phase) * 0.14,
        0.82 + Math.sin(phase * 1.3) * 0.28,
        1 + Math.cos(phase) * 0.14,
      );
      child.position.y = (index % 2) * 0.04 + Math.sin(phase) * 0.04;
    });
  });
  return (
    <group ref={ref} position={position}>
      {Array.from({ length: count }, (_, index) => (
        <group key={index} position={[(index - (count - 1) / 2) * 0.17 * scale, 0, 0]}>
          <mesh>
            <coneGeometry args={[0.1 * scale, 0.38 * scale, 6]} />
            <meshStandardMaterial depthTest={false} color="#e8642f" emissive="#d84a20" emissiveIntensity={0.9} transparent opacity={0.85} />
          </mesh>
          <mesh position={[0, -0.02, 0.025]}>
            <coneGeometry args={[0.055 * scale, 0.26 * scale, 6]} />
            <meshStandardMaterial depthTest={false} color="#ffd98a" emissive="#ffb54a" emissiveIntensity={1.4} transparent opacity={0.95} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

const FlickerLight = ({ position, color = '#ff6b3d', intensity = 1.6, distance = 3.5 }: {
  readonly position: [number, number, number];
  readonly color?: string;
  readonly intensity?: number;
  readonly distance?: number;
}) => {
  const ref = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.intensity = intensity * (
        0.78 + Math.sin(clock.elapsedTime * 9.3) * 0.12 + Math.sin(clock.elapsedTime * 17.7) * 0.1
      );
    }
  });
  return <pointLight ref={ref} position={position} color={color} intensity={intensity} distance={distance} />;
};

const DenseSmoke = ({ position, enabled, heavy = true }: {
  readonly position: [number, number, number];
  readonly enabled: boolean;
  readonly heavy?: boolean;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const count = heavy ? 8 : 5;
      const phase = (clock.elapsedTime * (heavy ? 0.2 : 0.28) + index / count) % 1;
      child.position.y = phase * (heavy ? 1.8 : 1.2);
      child.position.x = Math.sin(index * 2.1) * phase * 0.35;
      child.position.z = Math.cos(index * 1.7) * phase * 0.22;
      child.scale.setScalar(0.5 + phase * 1.4);
      const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.opacity = (1 - phase) * (heavy ? 0.4 : 0.3);
    });
  });
  if (!enabled) return null;
  return (
    <group ref={ref} position={position}>
      {Array.from({ length: heavy ? 8 : 5 }, (_, index) => (
        <mesh key={index}>
          <sphereGeometry args={[heavy ? 0.19 : 0.14, 8, 8]} />
          <meshStandardMaterial
            color={heavy ? '#3f474c' : '#7c878d'}
            transparent
            opacity={0.3}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
};

const WaterSurface = ({ position, radius, opacity = 0.55, flow = true }: {
  readonly position: [number, number, number];
  readonly radius: number;
  readonly opacity?: number;
  readonly flow?: boolean;
}) => {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const material = ref.current?.material as THREE.MeshStandardMaterial | undefined;
    if (material) material.opacity = opacity * (0.85 + Math.sin(clock.elapsedTime * 1.5) * 0.15);
    if (ref.current) ref.current.rotation.z = Math.sin(clock.elapsedTime * 0.7) * 0.02;
  });
  return (
    <group position={position}>
      <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius, 28]} />
        <meshStandardMaterial depthTest={false} color="#3f97c2" transparent opacity={opacity} metalness={0.25} roughness={0.2} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        <ringGeometry args={[radius * 0.88, radius * 0.98, 28]} />
        <meshBasicMaterial depthTest={false} color="#dff1f5" transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>
      {flow && <FlowStreaks radius={radius} />}
    </group>
  );
};

const FlowStreaks = ({ radius }: { readonly radius: number }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 0.6 + index * 0.27) % 1;
      child.position.x = (phase - 0.5) * radius * 1.6;
      child.position.y = 0.02 + Math.sin(phase * Math.PI) * 0.01;
    });
  });
  return (
    <group ref={ref}>
      {[0, 1, 2, 3].map((index) => (
        <mesh key={index} position={[0, 0.02, (index - 1.5) * radius * 0.34]}>
          <boxGeometry args={[0.22, 0.008, 0.018]} />
          <meshBasicMaterial depthTest={false} color="#dff1f5" transparent opacity={0.55} />
        </mesh>
      ))}
    </group>
  );
};

const Ripples = ({ radius = 0.4 }: { readonly radius?: number }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 0.5 + index / 3) % 1;
      child.scale.setScalar(0.4 + phase * 1.3);
      const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      material.opacity = (1 - phase) * 0.5;
    });
  });
  return (
    <group ref={ref} position={[0, 0.09, 0]}>
      {[0, 1, 2].map((index) => (
        <mesh key={index} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[radius * 0.8, radius, 24]} />
          <meshBasicMaterial depthTest={false} color="#c6e6ee" transparent opacity={0.4} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

const Foam = ({ radius = 0.4, count = 6 }: { readonly radius?: number; readonly count?: number }) => (
  <group position={[0, 0.095, 0]}>
    {Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2;
      return (
        <mesh key={index} position={[Math.cos(angle) * radius, 0, Math.sin(angle) * radius]}>
          <sphereGeometry args={[0.02 + (index % 2) * 0.01, 6, 6]} />
          <meshBasicMaterial depthTest={false} color="#e8f6f8" transparent opacity={0.75} />
        </mesh>
      );
    })}
  </group>
);

const WaterJet = ({ position, height = 0.7, color = '#8fd0ef' }: {
  readonly position: [number, number, number];
  readonly height?: number;
  readonly color?: string;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 1.2 + index * 0.31) % 1;
      child.position.y = phase * height;
      child.scale.setScalar(0.6 + phase * 0.6);
    });
  });
  return (
    <group ref={ref} position={position}>
      {[0, 1, 2, 3].map((index) => (
        <mesh key={index} position={[Math.sin(index * 2.2) * 0.09, 0, Math.cos(index * 1.7) * 0.09]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial depthTest={false} color={color} transparent opacity={0.85} emissive={color} emissiveIntensity={0.25} />
        </mesh>
      ))}
    </group>
  );
};

const Sparks = ({ position, count = 9, spread = 0.5 }: {
  readonly position: [number, number, number];
  readonly count?: number;
  readonly spread?: number;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 0.9 + index / count + (index % 3) * 0.13) % 1;
      child.position.y = phase * 1.05;
      child.position.x = Math.sin(index * 3.7) * spread * phase;
      child.position.z = Math.cos(index * 2.3) * spread * phase;
      child.scale.setScalar(1 - phase * 0.75);
    });
  });
  return (
    <group ref={ref} position={position}>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index}>
          <sphereGeometry args={[0.03, 6, 6]} />
          <meshBasicMaterial depthTest={false} color={index % 2 === 0 ? '#ffe4a3' : '#f2a65a'} transparent opacity={0.95} />
        </mesh>
      ))}
    </group>
  );
};

const Drips = ({ position, count = 6, width = 0.4 }: {
  readonly position: [number, number, number];
  readonly count?: number;
  readonly width?: number;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 0.95 + index / count) % 1;
      child.position.y = -phase * 0.6;
      child.scale.setScalar(0.6 + phase * 0.6);
    });
  });
  return (
    <group ref={ref} position={position}>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[((index % 3) - 1) * width, 0, 0]}>
          <sphereGeometry args={[0.035, 6, 6]} />
          <meshStandardMaterial depthTest={false} color="#8fd0ef" transparent opacity={0.9} />
        </mesh>
      ))}
    </group>
  );
};

const Debris = ({ position, count = 7, spread = 0.5, color = '#8a7b66' }: {
  readonly position: [number, number, number];
  readonly count?: number;
  readonly spread?: number;
  readonly color?: string;
}) => {
  const dustRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    dustRef.current?.children.forEach((child, index) => {
      const phase = (clock.elapsedTime * 0.5 + index * 0.3) % 1;
      child.position.y = 0.06 + phase * 0.22;
      const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.opacity = (1 - phase) * 0.28;
    });
  });
  return (
    <group position={position}>
      {Array.from({ length: count }, (_, index) => (
        <mesh
          key={index}
          position={[Math.sin(index * 2.7) * spread, 0.03 + (index % 2) * 0.025, Math.cos(index * 1.9) * spread]}
          rotation={[0, index * 0.8, index % 2 ? 0.2 : -0.1]}
          scale={[1 + (index % 3) * 0.25, 1, 1]}
        >
          <boxGeometry args={[0.1, 0.05, 0.08]} />
          <meshStandardMaterial depthTest={false} color={color} roughness={1} />
        </mesh>
      ))}
      <group ref={dustRef}>
        {[0, 1, 2].map((index) => (
          <mesh key={index} position={[(index - 1) * 0.16, 0.06, 0.1]}>
            <sphereGeometry args={[0.12, 8, 8]} />
            <meshStandardMaterial depthTest={false} color="#a8a196" transparent opacity={0.25} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

const Grate = ({ position }: { readonly position: [number, number, number] }) => (
  <group position={position}>
    <mesh position={[0, 0.04, 0]}>
      <boxGeometry args={[0.44, 0.04, 0.36]} />
      <meshStandardMaterial depthTest={false} color="#26323a" metalness={0.4} roughness={0.6} />
    </mesh>
    {[-0.14, -0.05, 0.04, 0.13].map((offset) => (
      <mesh key={offset} position={[offset, 0.07, 0]}>
        <boxGeometry args={[0.025, 0.02, 0.32]} />
        <meshStandardMaterial depthTest={false} color="#c6d2d8" />
      </mesh>
    ))}
    <mesh position={[0, 0.075, -0.18]}>
      <boxGeometry args={[0.44, 0.015, 0.025]} />
      <meshStandardMaterial depthTest={false} color="#e8d9a3" />
    </mesh>
  </group>
);

const Barrier = ({ position, bent = false, rotation = 0 }: {
  readonly position: [number, number, number];
  readonly bent?: boolean;
  readonly rotation?: number;
}) => (
  <group position={position} rotation={[0, rotation, bent ? -0.3 : 0]}>
    <mesh position={[0, 0.2, 0]}>
      <boxGeometry args={[0.62, 0.18, 0.1]} />
      <meshStandardMaterial depthTest={false} color={bent ? '#8f3f3f' : '#c9bda4'} roughness={0.8} />
    </mesh>
    {[-0.22, -0.07, 0.08, 0.23].map((offset) => (
      <mesh key={offset} position={[offset, 0.2, 0.056]}>
        <boxGeometry args={[0.075, 0.18, 0.012]} />
        <meshStandardMaterial depthTest={false} color={bent ? '#f07878' : '#d9a28c'} />
      </mesh>
    ))}
    {[-0.26, 0.26].map((offset) => (
      <mesh key={offset} position={[offset, 0.1, 0]}>
        <boxGeometry args={[0.035, 0.2, 0.08]} />
        <meshStandardMaterial depthTest={false} color="#5c6870" />
      </mesh>
    ))}
  </group>
);

const Cone = ({ position }: { readonly position: [number, number, number] }) => (
  <group position={position}>
    <mesh position={[0, 0.07, 0]}>
      <coneGeometry args={[0.055, 0.14, 6]} />
      <meshStandardMaterial depthTest={false} color="#e8843f" />
    </mesh>
    <mesh position={[0, 0.06, 0]}>
      <cylinderGeometry args={[0.04, 0.045, 0.025, 6]} />
      <meshStandardMaterial depthTest={false} color="#f5e6c8" />
    </mesh>
  </group>
);

const HazardPerimeter = ({ radius = 0.55 }: { readonly radius?: number }) => (
  <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <ringGeometry args={[radius, radius + 0.055, 40]} />
      <meshBasicMaterial depthTest={false} color="#f07878" transparent opacity={0.7} side={THREE.DoubleSide} />
    </mesh>
    {[-1, -0.35, 0.35, 1].map((fraction) => (
      <Cone key={fraction} position={[fraction * radius, 0, radius * 0.85]} />
    ))}
  </group>
);

const Crowd = ({ position, count = 6, alarm = false }: {
  readonly position: [number, number, number];
  readonly count?: number;
  readonly alarm?: boolean;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      child.position.y = Math.abs(Math.sin(clock.elapsedTime * 2.2 + index)) * 0.05;
    });
  });
  const color = alarm ? '#f2a65a' : '#b9c6cd';
  return (
    <group ref={ref} position={position}>
      {Array.from({ length: count }, (_, index) => (
        <group key={index} position={[(index - (count - 1) / 2) * 0.16, 0, (index % 2) * 0.11]}>
          <mesh position={[0, 0.17, 0]}>
            <cylinderGeometry args={[0.035, 0.045, 0.23, 6]} />
            <meshStandardMaterial depthTest={false} color={color} />
          </mesh>
          <mesh position={[0, 0.33, 0]}>
            <sphereGeometry args={[0.046, 6, 6]} />
            <meshStandardMaterial depthTest={false} color="#d8b391" />
          </mesh>
        </group>
      ))}
    </group>
  );
};

const SootAndWindows = ({ height, glow = true }: { readonly height: number; readonly glow?: boolean }) => {
  const lightsRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    lightsRef.current?.children.forEach((child, index) => {
      const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.emissiveIntensity = glow ? 0.7 + Math.sin(clock.elapsedTime * 6 + index) * 0.25 : 0;
    });
  });
  return (
    <group>
      <mesh position={[0, height * 0.62, 0.42]}>
        <planeGeometry args={[0.7, height * 0.5]} />
        <meshBasicMaterial depthTest={false} color="#2b2624" transparent opacity={0.45} depthWrite={false} />
      </mesh>
      <group ref={lightsRef}>
        {[-0.23, 0, 0.23].map((offset) => (
          <mesh key={offset} position={[offset, height * 0.62, 0.43]}>
            <planeGeometry args={[0.12, 0.16]} />
            <meshStandardMaterial depthTest={false} color={glow ? '#ff9a4a' : '#20282e'} emissive={glow ? '#ff7a3d' : '#000000'} emissiveIntensity={0.8} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

const Crack = ({ points }: { readonly points: readonly [number, number, number][] }) => (
  <>
    <Line points={points as [number, number, number][]} color="#20282e" lineWidth={3.2} />
    <Line points={points.map(([x, y, z]) => [x, y + 0.005, z + 0.012]) as [number, number, number][]} color="#9aa8b1" lineWidth={1.1} />
  </>
);

/** Distinct infrastructure silhouettes so each utility incident reads correctly. */
const InfraModel = ({ variant, height }: {
  readonly variant: NonNullable<IncidentRecipe['infra']>;
  readonly height: number;
}) => {
  if (variant === 'pump') {
    return (
      <group position={[0, 0, 0.1]}>
        <mesh position={[0, 0.08, 0]}>
          <boxGeometry args={[0.55, 0.16, 0.4]} />
          <meshStandardMaterial color="#5c6870" />
        </mesh>
        {[-0.16, 0.16].map((offset) => (
          <mesh key={offset} position={[offset, 0.3, 0]}>
            <cylinderGeometry args={[0.11, 0.13, 0.4, 10]} />
            <meshStandardMaterial color="#8fa2aa" metalness={0.3} />
          </mesh>
        ))}
        <mesh position={[0, 0.48, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.04, 0.04, 0.5, 8]} />
          <meshStandardMaterial color="#6b6259" />
        </mesh>
      </group>
    );
  }
  if (variant === 'valve') {
    return (
      <group position={[0, 0.14, 0.12]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.07, 0.07, 0.62, 10]} />
          <meshStandardMaterial color="#6b6259" metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.16, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.12, 0.025, 6, 12]} />
          <meshStandardMaterial color="#d9a28c" />
        </mesh>
      </group>
    );
  }
  if (variant === 'tank') {
    return (
      <group position={[0, 0, 0.1]}>
        <mesh position={[0, 0.32, 0]}>
          <cylinderGeometry args={[0.22, 0.24, 0.6, 14]} />
          <meshStandardMaterial color="#a9c9d1" metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.64, 0]}>
          <cylinderGeometry args={[0.23, 0.23, 0.05, 14]} />
          <meshStandardMaterial color="#8fa2aa" />
        </mesh>
      </group>
    );
  }
  if (variant === 'hydrant') {
    return (
      <group position={[0, 0, 0.12]}>
        <mesh position={[0, 0.17, 0]}>
          <cylinderGeometry args={[0.09, 0.11, 0.34, 10]} />
          <meshStandardMaterial color="#c8473f" />
        </mesh>
        <mesh position={[0, 0.36, 0]}>
          <cylinderGeometry args={[0.13, 0.13, 0.05, 10]} />
          <meshStandardMaterial color="#e8d9a3" />
        </mesh>
        <mesh position={[0.13, 0.2, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.05, 0.05, 0.13, 8]} />
          <meshStandardMaterial color="#c8473f" />
        </mesh>
      </group>
    );
  }
  if (variant === 'panel') {
    return (
      <group position={[0, 0.12, 0.12]}>
        {[-0.2, 0, 0.2].map((offset) => (
          <mesh key={offset} position={[offset, 0.1, 0]} rotation={[-0.5, 0, (offset === 0 ? 0.2 : -0.15)]}>
            <boxGeometry args={[0.18, 0.02, 0.22]} />
            <meshStandardMaterial color="#7bb7e8" metalness={0.5} roughness={0.3} emissive="#3f97c2" emissiveIntensity={0.2} />
          </mesh>
        ))}
        <mesh position={[0, 0, -0.08]}>
          <boxGeometry args={[0.62, 0.08, 0.1]} />
          <meshStandardMaterial color="#5c6870" />
        </mesh>
      </group>
    );
  }
  if (variant === 'tower') {
    return (
      <group position={[0, 0, 0.05]}>
        {[-0.14, 0.14].map((x) => (
          <mesh key={x} position={[x, height * 0.5, 0]} rotation={[0, 0, x * 0.4]}>
            <cylinderGeometry args={[0.02, 0.04, height, 6]} />
            <meshStandardMaterial color="#8fa2aa" />
          </mesh>
        ))}
        <mesh position={[0, height * 0.85, 0]}>
          <boxGeometry args={[0.34, 0.06, 0.1]} />
          <meshStandardMaterial color="#5c6870" />
        </mesh>
        <mesh position={[0, height + 0.05, 0]}>
          <sphereGeometry args={[0.05, 8, 8]} />
          <meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.4} />
        </mesh>
      </group>
    );
  }
  if (variant === 'radar') {
    return (
      <group position={[0, 0, 0.1]}>
        <mesh position={[0, 0.26, 0]}>
          <cylinderGeometry args={[0.04, 0.07, 0.52, 8]} />
          <meshStandardMaterial color="#8fa2aa" />
        </mesh>
        <mesh position={[0, 0.6, 0]} rotation={[-0.5, 0, 0]}>
          <sphereGeometry args={[0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#c9d2d6" side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }
  return (
    <mesh position={[0, height * 0.2, 0.12]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.05, 0.05, 0.6, 8]} />
      <meshStandardMaterial color="#6b6259" />
    </mesh>
  );
};

/** Distinct vehicle silhouettes for transport and supply incidents. */
const IncidentVehicle = ({ variant }: { readonly variant: NonNullable<IncidentRecipe['vehicle']> }) => {
  const color = variant === 'bus' ? '#d8b25e' : variant === 'tanker' ? '#9fb6bd' : variant === 'wagon' ? '#8a7b66' : '#9fadb8';
  return (
    <group position={[-0.3, 0, 0.55]}>
      <mesh position={[0, 0.16, 0]}>
        <boxGeometry args={[variant === 'bus' ? 0.6 : 0.42, 0.22, 0.26]} />
        <meshStandardMaterial color={color} />
      </mesh>
      {variant === 'tanker' && (
        <mesh position={[0, 0.3, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.12, 0.12, 0.42, 12]} />
          <meshStandardMaterial color="#dfe8ea" metalness={0.3} />
        </mesh>
      )}
      {variant === 'bus' && (
        <mesh position={[0, 0.2, 0.14]}>
          <boxGeometry args={[0.44, 0.1, 0.02]} />
          <meshStandardMaterial color="#4a565e" />
        </mesh>
      )}
      {variant === 'engineer' && (
        <mesh position={[0, 0.32, 0]}>
          <boxGeometry args={[0.14, 0.05, 0.1]} />
          <meshStandardMaterial color="#f2a65a" emissive="#f2a65a" emissiveIntensity={1} />
        </mesh>
      )}
      {[-0.14, 0.14].map((offset) => (
        <mesh key={offset} position={[offset, 0.05, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.045, 0.045, 0.03, 8]} />
          <meshStandardMaterial color="#171d24" />
        </mesh>
      ))}
    </group>
  );
};

/** Atmospheric system covering storm, rain, heat, wind, fog, hail and ice. */
const WeatherEffect = ({ variant, height, smokeEnabled }: {
  readonly variant: NonNullable<IncidentRecipe['weather']>;
  readonly height: number;
  readonly smokeEnabled: boolean;
}) => {
  if (variant === 'storm') {
    return (
      <>
        <DenseSmoke position={[0, height + 1.1, 0]} enabled={smokeEnabled} heavy />
        <Line points={[[-0.24, height + 0.9, 0.1], [-0.08, height + 0.6, 0.12], [0.1, height + 0.8, 0.1], [0.34, height + 0.5, 0.12]]} color="#ffe4a3" lineWidth={2.8} />
        <FlickerLight position={[0, height + 0.8, 0]} color="#bfe8ff" intensity={1.2} />
        <WaterJet position={[0, 0.5, 0]} height={1} color="#9fc6dd" />
      </>
    );
  }
  if (variant === 'rain') {
    return (
      <>
        {[-0.3, -0.1, 0.1, 0.3].map((offset) => (
          <Line key={offset} points={[[offset, height + 0.5, 0], [offset - 0.08, 0.1, 0.05]]} color="#9fc6dd" lineWidth={1.2} dashed dashSize={0.12} gapSize={0.1} />
        ))}
        <WaterSurface position={[0, 0.08, 0.1]} radius={0.55} opacity={0.5} />
      </>
    );
  }
  if (variant === 'heat') {
    return (
      <>
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.55, 24]} />
          <meshStandardMaterial color="#f2a65a" transparent opacity={0.25} />
        </mesh>
        <pointLight position={[0, 1.4, 0]} color="#ffd08a" intensity={0.8} distance={3} />
      </>
    );
  }
  if (variant === 'wind') {
    return (
      <>
        <Debris position={[0.45, 0, 0]} count={12} spread={0.7} />
        <Line points={[[-0.5, 0.7, 0], [-0.1, 0.75, 0], [0.3, 0.68, 0], [0.6, 0.72, 0]]} color="#c9d6dc" lineWidth={1.4} dashed dashSize={0.14} gapSize={0.08} />
      </>
    );
  }
  if (variant === 'fog') return <DenseSmoke position={[0, 0.35, 0]} enabled heavy={false} />;
  if (variant === 'hail') return <Sparks position={[0, 0.6, 0]} count={14} spread={0.55} />;
  return (
    <>
      <Line points={[[-0.45, height * 0.72, 0], [0, height * 0.76, 0], [0.45, height * 0.7, 0]]} color="#dff1f5" lineWidth={2.4} />
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.5, 24]} />
        <meshStandardMaterial color="#bfe8ff" transparent opacity={0.35} metalness={0.4} />
      </mesh>
    </>
  );
};

/** Communications and alert equipment variants. */
const SignalModel = ({ variant, height }: { readonly variant: NonNullable<IncidentRecipe['infra']> | 'radio' | 'siren' | 'sign' | undefined; readonly height: number }) => (
  <group>
    <mesh position={[0, height * 0.7, 0.44]}>
      <planeGeometry args={[0.46, 0.18]} />
      <meshStandardMaterial color="#101a23" emissive="#7bb7e8" emissiveIntensity={variant === 'sign' ? 0.9 : 0.5} />
    </mesh>
    {variant === 'siren' && (
      <mesh position={[0, height + 0.12, 0]}>
        <cylinderGeometry args={[0.09, 0.11, 0.22, 10]} />
        <meshStandardMaterial color="#b23c38" />
      </mesh>
    )}
    <Line points={[[-0.32, height * 0.9, 0.3], [-0.1, height + 0.12, 0.3], [0.22, height * 0.88, 0.3]]} color="#7bb7e8" lineWidth={1.6} dashed dashSize={0.1} gapSize={0.06} />
  </group>
);

/** Incidents 31–70 share effect presets, but each gets a bespoke geometric
 * accent so it has its own recognisable silhouette in the 3D city. */
const BespokeAccents3D = ({ kind, height }: {
  readonly kind: IncidentVisualKind;
  readonly height: number;
}) => {
  switch (kind) {
    case 'grid-cascade': return <group>{[-0.3, 0, 0.3].map((x) => <mesh key={x} position={[x, height * 0.5, 0.42]}><planeGeometry args={[0.16, height * 0.7]} /><meshBasicMaterial color="#12202c" transparent opacity={0.7} depthTest={false} /></mesh>)}</group>;
    case 'transformer-explosion': return <group><mesh position={[0, 0.3, 0.2]}><boxGeometry args={[0.4, 0.25, 0.3]} /><meshStandardMaterial color="#2f2822" /></mesh><Sparks position={[0, 0.5, 0.2]} count={8} spread={0.4} /></group>;
    case 'hospital-generator-failure': return <group><mesh position={[0.4, 0.2, 0.2]}><boxGeometry args={[0.2, 0.4, 0.2]} /><meshStandardMaterial color="#5c6870" /></mesh><mesh position={[0.4, 0.45, 0.2]}><sphereGeometry args={[0.04, 8, 8]} /><meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.6} /></mesh></group>;
    case 'avenue-blackout': return <group>{[-0.4, 0, 0.4].map((x) => <mesh key={x} position={[x, 0.5, 0.2]}><cylinderGeometry args={[0.02, 0.02, 0.7, 6]} /><meshStandardMaterial color="#3a4650" /></mesh>)}</group>;
    case 'solar-array-damage': return <group>{[-0.25, 0.25].map((x) => <mesh key={x} position={[x, 0.2, 0.2]} rotation={[0.4, 0, 0.2]}><boxGeometry args={[0.3, 0.02, 0.25]} /><meshStandardMaterial color="#7bb7e8" metalness={0.5} /></mesh>)}</group>;
    case 'treatment-contamination': return <group><mesh position={[0, 0.2, 0.2]}><cylinderGeometry args={[0.2, 0.2, 0.4, 12]} /><meshStandardMaterial color="#6f8a6a" transparent opacity={0.8} /></mesh><mesh position={[0, 0.44, 0.2]}><cylinderGeometry args={[0.21, 0.21, 0.04, 12]} /><meshStandardMaterial color="#b6c9a2" /></mesh></group>;
    case 'pump-station-failure': return <group><mesh position={[0, 0.2, 0.2]}><boxGeometry args={[0.5, 0.2, 0.3]} /><meshStandardMaterial color="#5c6870" /></mesh><mesh position={[0, 0.42, 0.2]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.08, 0.08, 0.44, 8]} /><meshStandardMaterial color="#4a565e" /></mesh></group>;
    case 'reservoir-valve-burst': return <group><mesh position={[0, 0.2, 0.2]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.07, 0.07, 0.6, 8]} /><meshStandardMaterial color="#6b6259" /></mesh><mesh position={[0, 0.35, 0.2]}><torusGeometry args={[0.12, 0.025, 6, 12]} /><meshStandardMaterial color="#d9a28c" /></mesh></group>;
    case 'turbid-tap-water': return <group>{[-0.2, 0.2].map((x) => <mesh key={x} position={[x, 0.3, 0.42]}><boxGeometry args={[0.14, 0.3, 0.04]} /><meshStandardMaterial color="#6f8a6a" transparent opacity={0.8} /></mesh>)}</group>;
    case 'dry-fire-hydrant': return <group><mesh position={[0, 0.18, 0.2]}><cylinderGeometry args={[0.08, 0.1, 0.36, 10]} /><meshStandardMaterial color="#b23c38" /></mesh><Drips position={[0, 0.1, 0.3]} count={3} width={0.04} /></group>;
    case 'brown-water-main': return <group><mesh position={[0, 0.12, 0.2]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.05, 0.05, 0.5, 8]} /><meshStandardMaterial color="#6b6259" /></mesh><WaterJet position={[0.12, 0.14, 0.2]} height={0.5} color="#a4643f" /></group>;
    case 'filtration-bed-damage': return <group><mesh position={[0, 0.12, 0.2]}><boxGeometry args={[0.5, 0.2, 0.35]} /><meshStandardMaterial color="#6f8a6a" /></mesh><mesh position={[0, 0.26, 0.2]}><boxGeometry args={[0.54, 0.04, 0.4]} /><meshStandardMaterial color="#4f5a43" /></mesh></group>;
    case 'thunderstorm-front': return <group><DenseSmoke position={[0, height + 1, 0]} enabled heavy /><Line points={[[-0.3, height + 0.8, 0], [-0.1, height + 0.5, 0], [0.1, height + 0.7, 0], [0.3, height + 0.45, 0]]} color="#ffe4a3" lineWidth={2.6} /></group>;
    case 'heavy-rain-warning': return <group>{[-0.3, 0, 0.3].map((x) => <Line key={x} points={[[x, 1, 0], [x - 0.05, 0.1, 0]]} color="#9fc6dd" lineWidth={1.2} dashed dashSize={0.12} gapSize={0.1} />)}</group>;
    case 'heatwave': return <group><mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.5, 24]} /><meshStandardMaterial color="#f2c46a" transparent opacity={0.25} /></mesh></group>;
    case 'high-wind-event': return <group><Line points={[[-0.5, 0.7, 0], [0, 0.75, 0], [0.5, 0.68, 0]]} color="#c9d6dc" lineWidth={1.6} dashed dashSize={0.14} gapSize={0.08} /><Debris position={[0.4, 0, 0]} count={8} spread={0.5} /></group>;
    case 'dense-fog-bank': return <group><DenseSmoke position={[0, 0.4, 0]} enabled heavy={false} /><DenseSmoke position={[0.3, 0.2, 0.2]} enabled heavy={false} /></group>;
    case 'hailstorm': return <group><Sparks position={[0, 0.6, 0]} count={14} spread={0.5} /><mesh position={[0, 0.05, 0.2]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.4, 16]} /><meshStandardMaterial color="#bfe8ff" transparent opacity={0.4} /></mesh></group>;
    case 'ice-storm': return <group><Line points={[[-0.45, height * 0.7, 0], [0, height * 0.72, 0], [0.45, height * 0.68, 0]]} color="#dff1f5" lineWidth={2.2} /><mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.5, 24]} /><meshStandardMaterial color="#bfe8ff" transparent opacity={0.35} metalness={0.4} /></mesh></group>;
    case 'shelter-overflow': return <group><mesh position={[0, 0.2, 0.42]}><boxGeometry args={[0.5, 0.3, 0.06]} /><meshStandardMaterial color="#d9a28c" /></mesh><Crowd position={[0, 0, 0.6]} count={7} alarm /></group>;
    case 'temporary-shelter-collapse': return <group><mesh position={[0, 0.18, 0.2]} rotation={[0.5, 0, 0.3]}><planeGeometry args={[0.6, 0.4]} /><meshStandardMaterial color="#b9ae98" side={THREE.DoubleSide} /></mesh><Debris position={[0, 0, 0.3]} count={8} spread={0.4} /></group>;
    case 'evacuation-route-blocked': return <group><BlockedRouteBarriers /><Crowd position={[0.4, 0, 0.5]} count={5} alarm /></group>;
    case 'school-lockdown': return <group><mesh position={[0, height * 0.7, 0.46]}><planeGeometry args={[0.4, 0.16]} /><meshBasicMaterial color="#3a2a12" /></mesh><Crowd position={[0, 0, 0.35]} count={3} /></group>;
    case 'nursing-home-evacuation': return <group><mesh position={[0, 0.12, 0.4]}><boxGeometry args={[0.34, 0.18, 0.2]} /><meshStandardMaterial color="#dfe8ea" /></mesh><Crowd position={[0.4, 0, 0.5]} count={5} alarm /></group>;
    case 'displaced-families-arrival': return <group><Crowd position={[0, 0, 0.5]} count={8} /><mesh position={[0, 0.3, 0.42]}><boxGeometry args={[0.4, 0.2, 0.05]} /><meshStandardMaterial color="#d8cbb0" /></mesh></group>;
    case 'night-cold-exposure': return <group><Crowd position={[0, 0, 0.4]} count={6} alarm /><mesh position={[0, 0.1, 0.55]}><boxGeometry args={[0.5, 0.06, 0.2]} /><meshStandardMaterial color="#b9c6cd" /></mesh></group>;
    case 'cell-tower-down': return <group><mesh position={[0, height * 0.5, 0]} rotation={[0, 0, 0.4]}><cylinderGeometry args={[0.03, 0.05, height, 6]} /><meshStandardMaterial color="#8fa2aa" /></mesh><mesh position={[0.2, 0.1, 0.2]}><sphereGeometry args={[0.05, 8, 8]} /><meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.4} /></mesh></group>;
    case 'emergency-radio-failure': return <group><mesh position={[0, 0.3, 0.42]}><boxGeometry args={[0.34, 0.2, 0.1]} /><meshStandardMaterial color="#26323a" /></mesh><Line points={[[-0.2, 0.7, 0.4], [0, 0.85, 0.4], [0.2, 0.7, 0.4]]} color="#7bb7e8" lineWidth={1.4} dashed dashSize={0.08} gapSize={0.06} /></group>;
    case 'fiber-cut': return <group><mesh position={[0, 0.04, 0.2]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.18, 0.28, 16]} /><meshBasicMaterial color="#c9bda4" side={THREE.DoubleSide} /></mesh><Line points={[[-0.3, 0.06, 0.2], [-0.05, 0.06, 0.2], [0.05, 0.12, 0.2], [0.3, 0.06, 0.2]]} color="#f2a65a" lineWidth={1.6} /></group>;
    case 'call-centre-overload': return <group>{[-0.2, 0, 0.2].map((x) => <mesh key={x} position={[x, 0.3, 0.45]}><planeGeometry args={[0.14, 0.18]} /><meshStandardMaterial color="#7bb7e8" emissive="#7bb7e8" emissiveIntensity={0.6} /></mesh>)}</group>;
    case 'public-alert-failure': return <group><mesh position={[0, 0.5, 0.2]}><cylinderGeometry args={[0.05, 0.08, 0.4, 8]} /><meshStandardMaterial color="#b23c38" /></mesh><mesh position={[0, 0.74, 0.2]}><sphereGeometry args={[0.06, 8, 8]} /><meshStandardMaterial color="#4a565e" /></mesh></group>;
    case 'weather-radar-offline': return <group><mesh position={[0, 0.5, 0.2]}><cylinderGeometry args={[0.04, 0.06, 0.5, 8]} /><meshStandardMaterial color="#8fa2aa" /></mesh><mesh position={[0, 0.78, 0.2]} rotation={[-0.5, 0, 0]}><sphereGeometry args={[0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#5c6870" side={THREE.DoubleSide} /></mesh></group>;
    case 'digital-signage-jamming': return <group><mesh position={[0, height * 0.6, 0.46]}><planeGeometry args={[0.5, 0.28]} /><meshStandardMaterial color="#101a23" emissive="#f07878" emissiveIntensity={0.6} /></mesh><Line points={[[-0.2, height * 0.65, 0.47], [0.1, height * 0.58, 0.47], [0.2, height * 0.63, 0.47]]} color="#ffe4a3" lineWidth={1.4} /></group>;
    case 'stranded-delivery-van': return <group><mesh position={[0, 0.16, 0.45]}><boxGeometry args={[0.42, 0.24, 0.26]} /><meshStandardMaterial color="#9fadb8" /></mesh><mesh position={[0, 0.26, 0.58]}><boxGeometry args={[0.18, 0.12, 0.02]} /><meshStandardMaterial color="#4a565e" /></mesh></group>;
    case 'warehouse-roof-collapse': return <group><mesh position={[0, height + 0.05, 0]} rotation={[0.4, 0, 0.25]}><boxGeometry args={[0.7, 0.06, 0.6]} /><meshStandardMaterial color="#8d7a68" /></mesh><Debris position={[0, 0, 0.3]} count={10} spread={0.45} /></group>;
    case 'cargo-spill-at-depot': return <group>{([[-0.25, 0.1], [0, 0], [0.28, 0.14]] as const).map(([x, z], i) => <mesh key={i} position={[x, 0.12, z]} rotation={[0, i, i % 2 ? 0.4 : 0]}><boxGeometry args={[0.2, 0.2, 0.2]} /><meshStandardMaterial color={i === 1 ? '#8a795f' : '#b09d85'} /></mesh>)}</group>;
    case 'fuel-tanker-leak': return <group><mesh position={[0, 0.24, 0.45]}><cylinderGeometry args={[0.14, 0.14, 0.44, 12]} /><meshStandardMaterial color="#dfe8ea" /></mesh><mesh position={[0, 0.05, 0.2]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.35, 20]} /><meshStandardMaterial color="#6b6259" transparent opacity={0.8} /></mesh></group>;
    case 'medical-supply-shortage': return <group>{[-0.2, 0, 0.2].map((x) => <mesh key={x} position={[x, 0.25, 0.44]}><boxGeometry args={[0.14, 0.4, 0.06]} /><meshStandardMaterial color="#dfe8ea" transparent opacity={0.35} /></mesh>)}</group>;
    case 'grocery-stockout': return <group>{[-0.22, 0.22].map((x) => <mesh key={x} position={[x, 0.2, 0.44]}><boxGeometry args={[0.18, 0.32, 0.06]} /><meshStandardMaterial color="#9fb6bd" transparent opacity={0.3} /></mesh>)}</group>;
    case 'rail-freight-derailment': return <group>{[-0.3, 0.25].map((x, i) => <mesh key={x} position={[x, 0.16, 0.3]} rotation={[0, i ? 0.4 : -0.5, i ? 0.4 : -0.3]}><boxGeometry args={[0.26, 0.24, 0.3]} /><meshStandardMaterial color="#8a7b66" /></mesh>)}</group>;
    default: return null;
  }
};

const BlockedRouteBarriers = () => (
  <group><Cone position={[-0.5, 0, 0.4]} /><Cone position={[0.5, 0, 0.4]} /></group>
);

/** Generic Three.js preset renderer for incidents 31–70. */
const PresetEffects3D = ({ recipe, height, smokeEnabled, tile, intensity, kind }: {
  readonly recipe: IncidentRecipe;
  readonly height: number;
  readonly smokeEnabled: boolean;
  readonly tile: { readonly x: number; readonly y: number };
  readonly intensity: number;
  readonly kind: IncidentVisualKind;
}) => (
  <group scale={0.85 + intensity * 0.3}>
    {recipe.effects.includes('water') && CITY.roads
      .filter((road) => Math.abs(road.x - tile.x) + Math.abs(road.y - tile.y) <= 2)
      .slice(0, 8)
      .map((road) => {
        const [rx, rz] = world(road.x, road.y);
        const [wx, wz] = world(tile.x, tile.y);
        return (
          <mesh key={`wet-${road.x}-${road.y}`} rotation={[-Math.PI / 2, 0, 0]} position={[rx - wx, 0.07, rz - wz]}>
            <circleGeometry args={[0.38, 16]} />
            <meshStandardMaterial color="#3f97c2" transparent opacity={0.22} />
          </mesh>
        );
      })}
    {recipe.effects.includes('dark') && CITY.buildings
      .filter((building) => Math.abs(building.x - tile.x) + Math.abs(building.y - tile.y) <= 2)
      .slice(0, 8)
      .map((building) => {
        const [bx, bz] = world(building.x, building.y);
        const [wx, wz] = world(tile.x, tile.y);
        const h = buildingForm(building).height;
        return (
          <mesh key={`dim-${building.id}`} position={[bx - wx, h * 0.5, bz - wz + 0.43]}>
            <planeGeometry args={[0.62, h]} />
            <meshBasicMaterial color="#0a1018" transparent opacity={0.28} depthTest={false} />
          </mesh>
        );
      })}
    {recipe.effects.includes('dark') && (
      <>
        <mesh position={[0, height * 0.5, 0.44]}>
          <planeGeometry args={[0.76, height]} />
          <meshBasicMaterial color="#0a1018" transparent opacity={0.62} depthTest={false} />
        </mesh>
        {[-0.22, 0, 0.22].map((offset) => (
          <mesh key={offset} position={[offset, height * 0.55, 0.46]}>
            <planeGeometry args={[0.12, 0.16]} />
            <meshBasicMaterial color="#18232a" transparent opacity={0.85} depthTest={false} />
          </mesh>
        ))}
      </>
    )}
    {recipe.effects.includes('smoke') && <DenseSmoke position={[0.1, height + 0.1, 0]} enabled={smokeEnabled} heavy />}
    {recipe.effects.includes('fire') && (
      <>
        <Flames position={[0, Math.max(0.3, height * 0.4), 0.3]} scale={1} count={5} />
        <Sparks position={[0, height * 0.5, 0.3]} count={8} spread={0.4} />
        <FlickerLight position={[0, 0.7, 0.2]} />
      </>
    )}
    {recipe.effects.includes('water') && (
      <>
        <WaterSurface position={[0, 0.08, 0.15]} radius={0.58} opacity={0.68} />
        <Ripples radius={0.4} />
        <Foam radius={0.5} />
        <WaterJet position={[0, 0.16, 0.1]} height={0.85} />
        {recipe.infra === 'pipe' && <WaterJet position={[0, 0.16, 0.1]} height={0.7} color="#a4643f" />}
      </>
    )}
    {recipe.effects.includes('debris') && <Debris position={[0, 0, 0.2]} count={11} spread={0.48} />}
    {recipe.effects.includes('crowd') && (
      <>
        <Crowd position={[0.6, 0, 0.5]} count={6} alarm />
        <Crowd position={[-0.5, 0, 0.35]} count={3} />
      </>
    )}
    {recipe.effects.includes('barrier') && (
      <>
        <Cone position={[-0.52, 0, 0.42]} />
        <Cone position={[0.52, 0, 0.42]} />
        <Barrier position={[0, 0, 0.55]} />
        <Barrier position={[-0.34, 0, 0.48]} rotation={0.3} />
      </>
    )}
    {recipe.effects.includes('electric') && (
      <>
        <Sparks position={[0, height * 0.5, 0.25]} count={12} spread={0.5} />
        <Line points={[[-0.36, height * 0.7, 0.3], [-0.14, height * 0.6, 0.32], [0.08, height * 0.5, 0.3], [0.36, height * 0.62, 0.3]]} color="#bfe8ff" lineWidth={2.2} />
        <FlickerLight position={[0, height * 0.5, 0.25]} color="#bfe8ff" intensity={0.9} />
      </>
    )}
    {recipe.effects.includes('crack') && (
      <>
        <Line points={[[-0.45, 0.1, -0.1], [-0.18, 0.1, 0.08], [0.1, 0.1, -0.12], [0.42, 0.1, 0.1]]} color="#20282e" lineWidth={3.2} />
        <Line points={[[-0.43, 0.11, -0.08], [-0.16, 0.11, 0.1], [0.12, 0.11, -0.1], [0.4, 0.11, 0.12]]} color="#c6d2d8" lineWidth={1} />
      </>
    )}
    {recipe.effects.includes('lights') && (
      <>
        {[-0.22, 0.22].map((offset) => (
          <mesh key={offset} position={[offset, height * 0.5, 0.46]}>
            <boxGeometry args={[0.08, 0.06, 0.03]} />
            <meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.4} />
          </mesh>
        ))}
        <FlickerLight position={[0, height * 0.5, 0.3]} color="#ff5d5d" intensity={0.7} />
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather && <WeatherEffect variant={recipe.weather} height={height} smokeEnabled={smokeEnabled} />}
    {recipe.effects.includes('vehicle') && recipe.vehicle && <IncidentVehicle variant={recipe.vehicle} />}
    {recipe.effects.includes('cargo') && (
      <>
        {[-0.24, 0, 0.24].map((offset, index) => (
          <group key={offset}>
            <mesh position={[offset, 0.1, 0.12]} rotation={[0, index * 0.4, index === 1 ? 0.35 : 0]}>
              <boxGeometry args={[0.17, 0.2, 0.17]} />
              <meshStandardMaterial color={index === 1 ? '#8a795f' : '#b09d85'} />
            </mesh>
            <mesh position={[offset, 0.21, 0.12]}>
              <boxGeometry args={[0.17, 0.015, 0.17]} />
              <meshStandardMaterial color="#e8d9a3" />
            </mesh>
          </group>
        ))}
      </>
    )}
    {recipe.effects.includes('signal') && <SignalModel variant={recipe.infra} height={height} />}
    {recipe.effects.includes('infra') && recipe.infra && <InfraModel variant={recipe.infra} height={height} />}
    <BespokeAccents3D kind={kind} height={height} />
  </group>
);

/** Compact Three.js primitives for the authored incident compositions below. */
const BBox = ({ p, s, c, rot, op }: {
  readonly p: [number, number, number]; readonly s: [number, number, number];
  readonly c: string; readonly rot?: [number, number, number]; readonly op?: number;
}) => (
  <mesh position={p} rotation={rot ?? [0, 0, 0]}>
    <boxGeometry args={s} />
    <meshStandardMaterial color={c} depthTest={false} transparent={op !== undefined} opacity={op ?? 1} />
  </mesh>
);

const BCyl = ({ p, r, h, c, rot, op }: {
  readonly p: [number, number, number]; readonly r: number | [number, number];
  readonly h: number; readonly c: string; readonly rot?: [number, number, number]; readonly op?: number;
}) => (
  <mesh position={p} rotation={rot ?? [0, 0, 0]}>
    <cylinderGeometry args={typeof r === 'number' ? [r, r, h, 10] : [r[0], r[1], h, 10]} />
    <meshStandardMaterial color={c} depthTest={false} transparent={op !== undefined} opacity={op ?? 1} />
  </mesh>
);

const BDisc = ({ p, r, c, op }: {
  readonly p: [number, number, number]; readonly r: number; readonly c: string; readonly op?: number;
}) => (
  <mesh position={p} rotation={[-Math.PI / 2, 0, 0]}>
    <circleGeometry args={[r, 22]} />
    <meshStandardMaterial color={c} transparent opacity={op ?? 0.55} depthTest={false} />
  </mesh>
);

const BLine = ({ pts, c, w = 1.6 }: {
  readonly pts: readonly [number, number, number][]; readonly c: string; readonly w?: number;
}) => <Line points={pts} color={c} lineWidth={w} />;

const BDash = ({ pts, c, w = 1.4 }: {
  readonly pts: readonly [number, number, number][]; readonly c: string; readonly w?: number;
}) => <Line points={pts} color={c} lineWidth={w} dashed dashSize={0.1} gapSize={0.07} />;

const BPanel = ({ p, s, c, emissive }: {
  readonly p: [number, number, number]; readonly s: [number, number];
  readonly c: string; readonly emissive?: string;
}) => (
  <mesh position={p}>
    <planeGeometry args={s} />
    <meshStandardMaterial color={c} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 0.9 : 0} depthTest={false} />
  </mesh>
);

/** Authored visual states for preview incidents 31–70. Each kind has a distinct
 * composition in the 3D city; the generic recipe renderer is a live fallback. */
type BespokeProps3D = {
  readonly kind: IncidentVisualKind;
  readonly height: number;
  readonly smokeEnabled: boolean;
};

const BespokeEffects3D = (p: BespokeProps3D) => {
  const { kind, height: h, smokeEnabled } = p;
  switch (kind) {
    case 'grid-cascade':
      return (
        <>
          {[-0.38, 0, 0.38].map((off, index) => (
            <group key={off} position={[off, 0, 0.35]}>
              <BPanel p={[0, h * 0.5, 0]} s={[0.34, h]} c="#0a1018" />
              {[-0.16, 0.16].map((win) => (
                <BBox key={win} p={[win, h * (0.4 + index * 0.12), 0.02]} s={[0.07, 0.1, 0.02]} c={index === 0 ? '#3f4a52' : '#e8c46a'} />
              ))}
            </group>
          ))}
          <BLine pts={[[-0.4, h * 0.8, 0.4], [-0.18, h * 0.68, 0.42], [0.06, h * 0.74, 0.4], [0.4, h * 0.58, 0.42]]} c="#bfe8ff" w={2.2} />
          <Crowd position={[0.6, 0, 0.55]} count={3} alarm />
        </>
      );
    case 'transformer-explosion':
      return (
        <>
          <HazardPerimeter radius={0.62} />
          <BBox p={[0, h * 0.3, 0]} s={[0.62, h * 0.6, 0.5]} c="#20282e" />
          <Flames position={[0, Math.max(0.55, h * 0.45), 0.3]} scale={1.2} count={6} />
          <DenseSmoke position={[0.1, h + 0.1, 0]} enabled={smokeEnabled} heavy />
          <Sparks position={[0, h * 0.5, 0.32]} count={14} spread={0.6} />
          <Debris position={[0, 0, 0.28]} count={11} spread={0.5} color="#4a4139" />
          <FlickerLight position={[0, 0.85, 0.2]} />
        </>
      );
    case 'hospital-generator-failure':
      return (
        <>
          <BPanel p={[0, h * 0.5, 0.44]} s={[0.76, h]} c="#0a1018" />
          {[-0.22, 0, 0.22].map((off, index) => (
            <BBox key={off} p={[off, h * (0.4 + index * 0.08), 0.46]} s={[0.12, 0.16, 0.02]} c="#e8c46a" />
          ))}
          <BBox p={[0.46, 0.22, 0.1]} s={[0.22, 0.42, 0.22]} c="#6b6259" />
          <BCyl p={[0.46, 0.48, 0.1]} r={0.11} h={0.06} c="#d9a28c" />
          <BLine pts={[[0.46, 0.52, 0.12], [0.46, 0.68, 0.12]]} c="#f07878" w={1.6} />
          <FlickerLight position={[0, h * 0.6, 0.3]} color="#ff5d5d" intensity={0.8} />
          <Crowd position={[-0.5, 0, 0.4]} count={3} />
        </>
      );
    case 'avenue-blackout':
      return (
        <>
          {[-0.55, -0.28, 0, 0.28, 0.55].map((off, index) => (
            <group key={off}>
              <BCyl p={[off, 0.35, 0]} r={0.018} h={0.7} c="#2f3c44" />
              <mesh position={[off, 0.72, 0]}>
                <sphereGeometry args={[0.05, 8, 8]} />
                <meshStandardMaterial color={index === 2 ? '#e8c46a' : '#10161c'} emissive={index === 2 ? '#e8c46a' : '#000000'} emissiveIntensity={0.8} />
              </mesh>
            </group>
          ))}
          <BDisc p={[-0.2, 0.09, 0.3]} r={0.16} c="#f2c46a" op={0.5} />
          <BDisc p={[0.28, 0.09, 0.34]} r={0.16} c="#f2c46a" op={0.4} />
          <pointLight position={[0, 0.5, 0.25]} color="#ffd08a" intensity={0.35} distance={2.5} />
        </>
      );
    case 'solar-array-damage':
      return (
        <>
          {[-0.3, 0, 0.3].map((off, index) => (
            <group key={off} rotation={[index === 1 ? -0.35 : -0.55, 0, index === 1 ? 0.3 : -0.2]} position={[off, 0.18, 0.1]}>
              <BBox p={[0, 0, 0]} s={[0.26, 0.025, 0.3]} c={index === 1 ? '#3f4a52' : '#7bb7e8'} />
              <BLine pts={[[-0.12, 0.02, -0.12], [-0.02, 0.02, 0.02], [0.1, 0.02, -0.08]]} c="#e8d9a3" w={1} />
            </group>
          ))}
          <Debris position={[0, 0, 0.25]} count={9} spread={0.45} />
          <Crowd position={[0.55, 0, 0.45]} count={2} />
        </>
      );
    case 'treatment-contamination':
      return (
        <>
          <InfraModel variant="tank" height={h} />
          <BDisc p={[0, 0.34, 0.1]} r={0.19} c="#6f8a6a" op={0.85} />
          <mesh position={[0, 0.7, 0.1]}>
            <sphereGeometry args={[0.07, 8, 8]} />
            <meshStandardMaterial color="#3a2a12" emissive="#e8c46a" emissiveIntensity={0.7} />
          </mesh>
          <BLine pts={[[0.24, 0.3, 0.1], [0.45, 0.3, 0.1], [0.45, 0.5, 0.1]]} c="#8a7b66" w={2} />
          <WaterSurface position={[0.3, 0.08, 0.25]} radius={0.32} opacity={0.4} />
        </>
      );
    case 'pump-station-failure':
      return (
        <>
          <InfraModel variant="pump" height={h} />
          <BLine pts={[[0, 0.85, 0], [0, 0.55, 0], [-0.1, 0.65, 0], [0, 0.55, 0], [0.1, 0.65, 0]]} c="#f07878" w={2} />
          <WaterSurface position={[0, 0.07, 0.3]} radius={0.42} opacity={0.35} />
          <BPanel p={[0.3, 0.42, 0.3]} s={[0.18, 0.1]} c="#101a23" emissive="#f07878" />
        </>
      );
    case 'reservoir-valve-burst':
      return (
        <>
          <InfraModel variant="valve" height={h} />
          <WaterJet position={[0.12, 0.25, 0.14]} height={0.8} />
          <WaterSurface position={[0.15, 0.08, 0.22]} radius={0.55} opacity={0.68} />
          <Ripples radius={0.4} />
          <Foam radius={0.48} />
          <Cone position={[-0.5, 0, 0.4]} />
        </>
      );
    case 'turbid-tap-water':
      return (
        <>
          <BBox p={[0, h * 0.42, 0]} s={[0.6, h * 0.84, 0.5]} c="#c9b8a4" />
          <BPanel p={[0, h * 0.5, 0.26]} s={[0.12, 0.18]} c="#18232a" />
          <mesh position={[0, 0.42, 0.3]} scale={[0.6, 1, 0.6]}>
            <sphereGeometry args={[0.12, 10, 10]} />
            <meshStandardMaterial color="#a9a07e" transparent opacity={0.85} />
          </mesh>
          <BPanel p={[0.5, 0.36, 0.2]} s={[0.24, 0.12]} c="#3a2a12" emissive="#e8c46a" />
          <Crowd position={[-0.55, 0, 0.4]} count={3} />
        </>
      );
    case 'dry-fire-hydrant':
      return (
        <>
          <InfraModel variant="hydrant" height={h} />
          <BLine pts={[[0.15, 0.2, 0.14], [0.24, 0.1, 0.16]]} c="#8fa2aa" w={1.2} />
          <IncidentVehicle variant="engineer" />
          <BPanel p={[0.35, 0.6, 0.2]} s={[0.24, 0.1]} c="#3a2a12" emissive="#f07878" />
        </>
      );
    case 'brown-water-main':
      return (
        <>
          <BDisc p={[0, 0.07, 0.18]} r={0.55} c="#8a6a44" op={0.7} />
          <BCyl p={[0, 0.32, 0.1]} r={0.09} h={0.55} c="#a4643f" rot={[0, 0, 0.2]} />
          <Sparks position={[0, 0.55, 0.1]} count={8} spread={0.35} />
          <Debris position={[0.2, 0, 0.3]} count={6} spread={0.3} color="#5c4a3a" />
          <Barrier position={[0, 0, 0.5]} />
        </>
      );
    case 'filtration-bed-damage':
      return (
        <>
          {[-0.24, 0.24].map((off, index) => (
            <group key={off}>
              <BBox p={[off, 0.2, 0.1]} s={[0.38, 0.4, 0.32]} c="#8d98a1" />
              <BDisc p={[off, 0.24, 0.28]} r={0.14} c="#6f8a6a" op={0.85} />
              {index === 1 && <Debris position={[off, 0, 0.32]} count={6} spread={0.2} color="#5b7050" />}
            </group>
          ))}
          <Barrier position={[0, 0, 0.55]} />
          <BPanel p={[0, 0.6, 0.32]} s={[0.26, 0.1]} c="#101a23" emissive="#f07878" />
        </>
      );
    case 'thunderstorm-front':
      return (
        <>
          <mesh position={[0, h + 0.9, 0]}>
            <sphereGeometry args={[0.6, 12, 8]} />
            <meshStandardMaterial color="#3f474c" transparent opacity={0.8} />
          </mesh>
          <mesh position={[0.35, h + 1.1, 0]}>
            <sphereGeometry args={[0.42, 12, 8]} />
            <meshStandardMaterial color="#2f363b" transparent opacity={0.8} />
          </mesh>
          <BLine pts={[[-0.16, h + 0.75, 0.3], [0.02, h + 0.3, 0.32], [0.18, h + 0.6, 0.3], [0.34, h + 0.2, 0.32]]} c="#ffe4a3" w={3} />
          <BDash pts={[[-0.4, h + 0.3, 0], [-0.5, 0.2, 0.05]]} c="#9fc6dd" w={1.3} />
          <BDash pts={[[0.4, h + 0.3, 0], [0.3, 0.2, 0.05]]} c="#9fc6dd" w={1.3} />
          <FlickerLight position={[0, h + 0.5, 0]} color="#bfe8ff" intensity={1.2} />
        </>
      );
    case 'heavy-rain-warning':
      return (
        <>
          {[-0.4, -0.15, 0.15, 0.4].map((off) => (
            <BDash key={off} pts={[[off, h + 0.5, 0], [off - 0.12, 0.12, 0.05]]} c="#9fc6dd" w={1.2} />
          ))}
          <WaterSurface position={[0, 0.08, 0.15]} radius={0.55} opacity={0.6} />
          <Ripples radius={0.38} />
          <Foam radius={0.4} />
        </>
      );
    case 'heatwave':
      return (
        <>
          <BDisc p={[0, 0.06, 0]} r={0.62} c="#f2a65a" op={0.32} />
          <pointLight position={[0, 1.2, 0]} color="#ffd08a" intensity={0.9} distance={3} />
          <BBox p={[0.45, 0.42, 0.1]} s={[0.5, 0.03, 0.4]} c="#b09d85" />
          {[-0.15, 0.15].map((off) => <BCyl key={off} p={[0.45 + off, 0.22, 0.1]} r={0.02} h={0.42} c="#8a795f" />)}
          <Crowd position={[0.45, 0, 0.4]} count={4} />
        </>
      );
    case 'high-wind-event':
      return (
        <>
          <BDash pts={[[-0.6, 0.75, 0], [-0.1, 0.8, 0], [0.4, 0.72, 0], [0.7, 0.76, 0]]} c="#c9d6dc" w={1.4} />
          <BDash pts={[[-0.5, 0.45, 0.2], [0, 0.5, 0.2], [0.5, 0.44, 0.2]]} c="#c9d6dc" w={1.1} />
          <BCyl p={[-0.25, 0.3, 0]} r={0.04} h={0.6} c="#6f8a6a" rot={[0, 0, 0.4]} />
          <mesh position={[-0.1, 0.62, 0]} rotation={[0, 0, -0.4]}>
            <sphereGeometry args={[0.22, 8, 6]} />
            <meshStandardMaterial color="#6f8a6a" />
          </mesh>
          <Debris position={[0.35, 0, 0.25]} count={12} spread={0.6} />
        </>
      );
    case 'dense-fog-bank':
      return (
        <>
          <DenseSmoke position={[0, 0.4, 0]} enabled heavy={false} />
          <DenseSmoke position={[0.45, 0.6, 0.3]} enabled heavy={false} />
          <BDash pts={[[-0.5, 0.12, 0.5], [0.5, 0.12, 0.5]]} c="#cfdde3" w={1} />
        </>
      );
    case 'hailstorm':
      return (
        <>
          <Sparks position={[0, 0.6, 0]} count={16} spread={0.6} />
          <BBox p={[0, 0.38, 0.28]} s={[0.7, 0.04, 0.45]} c="#b09d85" rot={[0, 0, 0.08]} />
          <BBox p={[0, 0.34, 0.5]} s={[0.7, 0.03, 0.1]} c="#d96f4a" rot={[0, 0, 0.08]} />
          <WaterSurface position={[0, 0.07, 0.2]} radius={0.5} opacity={0.45} />
        </>
      );
    case 'ice-storm':
      return (
        <>
          <BLine pts={[[-0.5, h * 0.7, 0], [0, h * 0.76, 0], [0.5, h * 0.7, 0]]} c="#dff1f5" w={2.6} />
          <BDisc p={[0, 0.06, 0.1]} r={0.6} c="#bfe8ff" op={0.45} />
          <BLine pts={[[-0.35, 0.12, 0.35], [0.35, 0.12, 0.35]]} c="#eaf7ff" w={1.2} />
          <Cone position={[-0.5, 0, 0.45]} />
          <Cone position={[0.5, 0, 0.45]} />
        </>
      );
    case 'shelter-overflow':
      return (
        <>
          <BBox p={[0, h * 0.45, 0]} s={[0.85, h * 0.9, 0.6]} c="#9fb6bd" />
          <BPanel p={[0, h * 0.4, 0.31]} s={[0.3, 0.28]} c="#18232a" />
          <BPanel p={[0.55, h * 0.7, 0.32]} s={[0.34, 0.16]} c="#3a2a12" emissive="#f07878" />
          <Crowd position={[0, 0, 0.55]} count={9} alarm />
          <Barrier position={[0, 0, 0.7]} />
        </>
      );
    case 'temporary-shelter-collapse':
      return (
        <>
          <BBox p={[0, 0.3, 0]} s={[0.8, 0.35, 0.5]} c="#b09d85" rot={[0, 0, 0.18]} />
          <BBox p={[0.2, 0.12, 0.25]} s={[0.4, 0.25, 0.4]} c="#8a795f" rot={[0, 0.4, -0.3]} />
          <BCyl p={[-0.35, 0.25, 0]} r={0.02} h={0.5} c="#5c6870" rot={[0, 0, -0.4]} />
          <BCyl p={[0.35, 0.25, 0]} r={0.02} h={0.5} c="#5c6870" rot={[0, 0, 0.4]} />
          <Debris position={[0, 0, 0.4]} count={10} spread={0.5} />
          <Crowd position={[0.55, 0, 0.5]} count={5} alarm />
        </>
      );
    case 'evacuation-route-blocked':
      return (
        <>
          <IncidentVehicle variant="bus" />
          <group position={[0.5, 0, 0.2]}><IncidentVehicle variant="bus" /></group>
          <Barrier position={[-0.1, 0, 0.6]} />
          <BDash pts={[[0.2, 0.45, 0.35], [0.55, 0.6, 0.35], [0.75, 0.45, 0.35]]} c="#8fd3b8" w={1.6} />
          <Crowd position={[-0.45, 0, 0.5]} count={5} alarm />
        </>
      );
    case 'school-lockdown':
      return (
        <>
          <BBox p={[0, h * 0.45, 0]} s={[0.85, h * 0.9, 0.6]} c="#c9b8a4" />
          <BPanel p={[0, h * 0.28, 0.31]} s={[0.2, 0.3]} c="#2f3c44" emissive="#f07878" />
          <BPanel p={[0, h * 0.72, 0.32]} s={[0.6, 0.16]} c="#3a2a12" emissive="#f07878" />
          {[-0.24, 0.24].map((off) => (
            <BBox key={off} p={[off, h * 0.55, 0.32]} s={[0.14, 0.14, 0.02]} c="#e8c46a" />
          ))}
        </>
      );
    case 'nursing-home-evacuation':
      return (
        <>
          <IncidentVehicle variant="bus" />
          <group position={[0.5, 0, 0.35]}>
            <mesh position={[0, 0.45, 0]}><torusGeometry args={[0.12, 0.025, 8, 14]} /><meshStandardMaterial color="#8fd3b8" /></mesh>
            <BLine pts={[[0, 0.45, 0], [0, 0.18, 0], [-0.12, 0.08, 0], [0.12, 0.08, 0]]} c="#8fd3b8" w={1.6} />
          </group>
          <Crowd position={[-0.4, 0, 0.5]} count={4} alarm />
          <BDash pts={[[-0.1, 0.1, 0.6], [0.6, 0.1, 0.6]]} c="#8fd3b8" w={1.2} />
        </>
      );
    case 'displaced-families-arrival':
      return (
        <>
          <BBox p={[0, h * 0.45, 0]} s={[0.9, h * 0.9, 0.6]} c="#9fb6bd" />
          <BPanel p={[0, h * 0.72, 0.32]} s={[0.62, 0.16]} c="#3a2a12" emissive="#8fd3b8" />
          <BPanel p={[0, h * 0.32, 0.31]} s={[0.3, 0.3]} c="#18232a" />
          <Crowd position={[0, 0, 0.58]} count={7} />
          <BDash pts={[[-0.6, 0.1, 0.62], [0.6, 0.1, 0.62]]} c="#8fd3b8" w={1} />
        </>
      );
    case 'night-cold-exposure':
      return (
        <>
          <mesh position={[0.55, h + 0.4, -0.1]}>
            <sphereGeometry args={[0.18, 10, 10]} />
            <meshStandardMaterial color="#c9d6dc" emissive="#7bb7e8" emissiveIntensity={0.4} />
          </mesh>
          <Crowd position={[0, 0, 0.35]} count={5} alarm />
          <BBox p={[0, 0.12, 0.3]} s={[0.85, 0.04, 0.4]} c="#7bb7e8" op={0.65} />
          <BBox p={[0.5, 0.14, -0.1]} s={[0.22, 0.24, 0.22]} c="#8a795f" />
          <BPanel p={[0.5, 0.3, 0.03]} s={[0.14, 0.14]} c="#101a23" emissive="#8fd3b8" />
        </>
      );
    case 'cell-tower-down':
      return (
        <>
          <group rotation={[0, 0, 0.38]}>
            <InfraModel variant="tower" height={h} />
          </group>
          <mesh position={[0.3, h * 0.6, 0.2]}>
            <sphereGeometry args={[0.06, 8, 8]} />
            <meshStandardMaterial color="#10161c" emissive="#f07878" emissiveIntensity={0.6} />
          </mesh>
          <BBox p={[-0.42, 0.22, 0.3]} s={[0.28, 0.3, 0.25]} c="#3f4a52" />
          <Crowd position={[0.5, 0, 0.5]} count={3} />
        </>
      );
    case 'emergency-radio-failure':
      return (
        <>
          <BBox p={[0, 0.22, 0.1]} s={[0.36, 0.38, 0.26]} c="#5c6870" />
          <BPanel p={[0, 0.28, 0.24]} s={[0.22, 0.12]} c="#101a23" emissive="#7bb7e8" />
          <BDash pts={[[0.2, 0.5, 0.15], [0.45, 0.75, 0.15], [0.7, 0.5, 0.15]]} c="#7bb7e8" w={1.4} />
          <BLine pts={[[0.25, 0.55, 0.18], [0.65, 0.85, 0.18]]} c="#f07878" w={2} />
          <Crowd position={[-0.5, 0, 0.4]} count={3} alarm />
        </>
      );
    case 'fiber-cut':
      return (
        <>
          <BDisc p={[0, 0.07, 0.15]} r={0.42} c="#8a7b66" op={0.85} />
          <BLine pts={[[-0.4, 0.1, 0.15], [-0.08, 0.12, 0.15]]} c="#f07878" w={2} />
          <BLine pts={[[0.08, 0.12, 0.15], [0.4, 0.1, 0.15]]} c="#ffe4a3" w={2} />
          <mesh position={[0, 0.16, 0.15]}>
            <sphereGeometry args={[0.05, 8, 8]} />
            <meshStandardMaterial color="#ffe4a3" emissive="#ffe4a3" emissiveIntensity={1} />
          </mesh>
          <Crowd position={[0.5, 0, 0.45]} count={3} />
          <Cone position={[-0.5, 0, 0.45]} />
        </>
      );
    case 'call-centre-overload':
      return (
        <>
          <BBox p={[0, h * 0.45, 0]} s={[0.85, h * 0.9, 0.6]} c="#9fb6bd" />
          {[-0.25, 0, 0.25].map((off, index) => (
            <BBox key={off} p={[off, h * 0.45, 0.32]} s={[0.14, 0.1, 0.02]} c="#f07878" op={0.4 + index * 0.25} />
          ))}
          <BPanel p={[0, h * 0.72, 0.32]} s={[0.6, 0.16]} c="#3a2a12" emissive="#f07878" />
          <Crowd position={[0.55, 0, 0.5]} count={4} alarm />
        </>
      );
    case 'public-alert-failure':
      return (
        <>
          <BCyl p={[0, h * 0.5, 0]} r={0.09} h={0.7} c="#b23c38" />
          <mesh position={[0, h + 0.05, 0]}>
            <sphereGeometry args={[0.12, 10, 10]} />
            <meshStandardMaterial color="#7a2f2a" />
          </mesh>
          <BDash pts={[[-0.35, h * 0.75, 0.1], [0, h + 0.2, 0.1], [0.35, h * 0.75, 0.1]]} c="#7bb7e8" w={1.3} />
          <BLine pts={[[-0.25, h * 0.8, 0.2], [0.25, h + 0.15, 0.2]]} c="#f07878" w={2} />
          <BPanel p={[0.45, 0.4, 0.25]} s={[0.28, 0.12]} c="#3a2a12" emissive="#f07878" />
        </>
      );
    case 'weather-radar-offline':
      return (
        <>
          <InfraModel variant="radar" height={h} />
          <BPanel p={[0.5, 0.4, 0.28]} s={[0.3, 0.22]} c="#10161c" />
          <BLine pts={[[0.38, 0.5, 0.3], [0.62, 0.3, 0.3]]} c="#f07878" w={1.6} />
          <Crowd position={[-0.45, 0, 0.4]} count={2} />
        </>
      );
    case 'digital-signage-jamming':
      return (
        <>
          <BBox p={[0, h * 0.55, 0]} s={[0.1, h, 0.1]} c="#5c6870" />
          <BPanel p={[0, h * 0.85, 0.08]} s={[0.8, 0.42]} c="#101a23" />
          <BBox p={[-0.2, h * 0.92, 0.1]} s={[0.34, 0.05, 0.02]} c="#7bb7e8" />
          <BBox p={[0.06, h * 0.84, 0.1]} s={[0.46, 0.05, 0.02]} c="#f07878" />
          <BBox p={[-0.12, h * 0.76, 0.1]} s={[0.56, 0.05, 0.02]} c="#e8c46a" />
          <FlickerLight position={[0, h * 0.85, 0.15]} color="#7bb7e8" intensity={0.7} />
        </>
      );
    case 'stranded-delivery-van':
      return (
        <>
          <IncidentVehicle variant="van" />
          <group position={[0.35, 0, 0.28]}>
            <BBox p={[0, 0.12, 0]} s={[0.2, 0.22, 0.2]} c="#b09d85" />
          </group>
          <Barrier position={[0.5, 0, 0.5]} />
          <BDash pts={[[-0.5, 0.5, 0.3], [-0.1, 0.65, 0.3], [0.2, 0.5, 0.3]]} c="#e8c46a" w={1.5} />
        </>
      );
    case 'warehouse-roof-collapse':
      return (
        <>
          <BBox p={[0, h * 0.32, 0]} s={[0.9, h * 0.64, 0.6]} c="#7f8a91" />
          <BBox p={[0, h * 0.68, 0]} s={[0.85, 0.06, 0.58]} c="#4a565e" rot={[0, 0, 0.14]} />
          <BBox p={[0.28, h * 0.5, 0.1]} s={[0.28, 0.35, 0.3]} c="#3f4a52" rot={[0.3, 0, 0.5]} />
          <Debris position={[0, 0, 0.38]} count={13} spread={0.55} />
          {[-0.25, 0, 0.25].map((off) => <BBox key={off} p={[off, 0.1, 0.42]} s={[0.2, 0.18, 0.2]} c="#b09d85" />)}
          <Cone position={[-0.55, 0, 0.55]} />
        </>
      );
    case 'cargo-spill-at-depot':
      return (
        <>
          {[
            { off: -0.32, rot: [0, 0, -0.9] as [number, number, number] },
            { off: 0, rot: [0, 0.4, 0.25] as [number, number, number] },
            { off: 0.32, rot: [0, 0, 0.7] as [number, number, number] },
          ].map((item) => (
            <BBox key={item.off} p={[item.off, 0.18, 0.2]} s={[0.3, 0.32, 0.3]} c="#b09d85" rot={item.rot} />
          ))}
          <Debris position={[0, 0, 0.45]} count={12} spread={0.55} />
          <Barrier position={[0, 0, 0.62]} />
        </>
      );
    case 'fuel-tanker-leak':
      return (
        <>
          <IncidentVehicle variant="tanker" />
          <BDisc p={[0.3, 0.07, 0.3]} r={0.6} c="#3a3230" op={0.8} />
          <BLine pts={[[0.05, 0.25, 0.25], [0.3, 0.12, 0.35]]} c="#5c4a3a" w={2} />
          <HazardPerimeter radius={0.72} />
          <Cone position={[-0.6, 0, 0.5]} />
          <Cone position={[0.6, 0, 0.5]} />
        </>
      );
    case 'medical-supply-shortage':
      return (
        <>
          <BBox p={[0, h * 0.42, 0]} s={[0.8, h * 0.84, 0.5]} c="#9fb6bd" />
          {[-0.22, 0, 0.22].map((off) => (
            <group key={off}>
              <BBox p={[off, h * 0.28, 0.26]} s={[0.18, 0.02, 0.02]} c="#4a565e" />
              <BBox p={[off, h * 0.5, 0.26]} s={[0.18, 0.02, 0.02]} c="#4a565e" />
            </group>
          ))}
          <IncidentVehicle variant="van" />
          <BPanel p={[0.45, 0.6, 0.25]} s={[0.16, 0.16]} c="#101a23" emissive="#8fd3b8" />
        </>
      );
    case 'grocery-stockout':
      return (
        <>
          {[-0.32, 0, 0.32].map((off) => (
            <group key={off}>
              <BBox p={[off, 0.24, 0]} s={[0.28, 0.48, 0.3]} c="#c9b8a4" />
              <BBox p={[off, 0.42, 0.16]} s={[0.24, 0.02, 0.02]} c="#8a795f" />
            </group>
          ))}
          <BBox p={[0.6, 0.14, 0.2]} s={[0.24, 0.26, 0.24]} c="#b09d85" />
          <BPanel p={[0.6, 0.32, 0.33]} s={[0.14, 0.14]} c="#101a23" emissive="#8fd3b8" />
          <Crowd position={[-0.55, 0, 0.45]} count={3} />
        </>
      );
    case 'rail-freight-derailment':
      return (
        <>
          <BLine pts={[[-0.7, 0.08, 0.4], [-0.2, 0.08, 0.38], [0.25, 0.08, 0.42], [0.7, 0.08, 0.38]]} c="#5c6870" w={2.4} />
          <BBox p={[-0.25, 0.22, 0.1]} s={[0.42, 0.3, 0.34]} c="#8a7b66" rot={[0, 0, -0.45]} />
          <BBox p={[0.3, 0.2, 0.28]} s={[0.42, 0.3, 0.34]} c="#6b6259" rot={[0.3, 0, 0.55]} />
          <BBox p={[0.05, 0.12, 0.5]} s={[0.18, 0.18, 0.18]} c="#b09d85" rot={[0, 0.4, 0.2]} />
          <Debris position={[0, 0, 0.5]} count={12} spread={0.6} />
          <Cone position={[-0.65, 0, 0.55]} />
          <Cone position={[0.65, 0, 0.55]} />
        </>
      );
    default:
      return null;
  }
};

/** Server-derived response choreography in the 3D world. */
const CREW_COLORS: Record<UnitType, { readonly jacket: string; readonly helmet: string }> = {
  rescue: { jacket: '#d9503f', helmet: '#f4d35e' },
  engineer: { jacket: '#f2c230', helmet: '#f7f7f2' },
  medical: { jacket: '#e8f4ef', helmet: '#3fae7a' },
  supply: { jacket: '#4a7fd1', helmet: '#f7f7f2' },
};
const CREW_PER_UNIT: Record<UnitType, number> = { rescue: 3, engineer: 3, medical: 2, supply: 2 };
const CREW_RADIUS = 0.5;

type Vec3 = [number, number, number];

/** Local offset (relative to the incident) of a crew's parked vehicle. */
const parkedOffset = (crew: ResponseCrew, tile: { readonly x: number; readonly y: number }): Vec3 => {
  const [px, pz] = world(crew.parkedAt.x, crew.parkedAt.y);
  const [ix, iz] = world(tile.x, tile.y);
  return [px - ix, 0, pz - iz];
};

/** Work spots spread on the vehicle's side of the incident, so crews never cross the hazard. */
const crewSlot = (parked: Vec3, index: number, count: number, crewIndex: number, crewCount: number): Vec3 => {
  const base = parked[0] === 0 && parked[2] === 0 ? crewIndex * 2.1 : Math.atan2(parked[2], parked[0]);
  const spread = 1.6;
  const slots = Math.max(1, count * crewCount);
  const n = crewIndex * count + index;
  const angle = base + (slots === 1 ? 0 : (n / (slots - 1) - 0.5) * spread);
  return [Math.cos(angle) * CREW_RADIUS, 0, Math.sin(angle) * CREW_RADIUS];
};

/** A responder that walks from the vehicle to a work spot, then works there. */
const CrewMember = ({ from, to, onSceneMs, arrivalMs, unitType, seed, done }: {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly onSceneMs: number;
  readonly arrivalMs: number;
  readonly unitType: UnitType;
  readonly seed: number;
  readonly done: boolean;
}) => {
  const ref = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Mesh>(null);
  // Anchor the walk to the arrival once, then animate smoothly between scene ticks.
  const anchor = useMemo(() => Date.now() - onSceneMs, [arrivalMs]);
  const colors = CREW_COLORS[unitType];
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const elapsed = Date.now() - anchor;
    const walk = done ? 1 - Math.min(1, Math.max(0, (elapsed - onSceneMs) / CREW_WALK_MS)) : Math.min(1, Math.max(0, elapsed / CREW_WALK_MS));
    const x = from[0] + (to[0] - from[0]) * walk;
    const z = from[2] + (to[2] - from[2]) * walk;
    const walking = walk > 0 && walk < 1;
    const t = clock.elapsedTime * (walking ? 9 : 4) + seed;
    ref.current.position.set(x, walking ? Math.abs(Math.sin(t)) * 0.025 : 0, z);
    // Face the hazard once in place, the destination while walking.
    const face = walking ? Math.atan2(to[0] - from[0], to[2] - from[2]) : Math.atan2(-x, -z);
    ref.current.rotation.y = face;
    if (arm.current) arm.current.rotation.x = walking ? Math.sin(t) * 0.6 : -0.9 + Math.sin(t) * 0.35;
  });
  return (
    <group ref={ref} position={from}>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.03, 0.035, 0.13, 6]} />
        <meshStandardMaterial depthTest={false} color="#2f3540" />
      </mesh>
      <mesh position={[0, 0.21, 0]}>
        <cylinderGeometry args={[0.042, 0.04, 0.12, 6]} />
        <meshStandardMaterial depthTest={false} color={colors.jacket} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <sphereGeometry args={[0.035, 8, 8]} />
        <meshStandardMaterial depthTest={false} color="#e0b08c" />
      </mesh>
      <mesh position={[0, 0.325, 0]}>
        <sphereGeometry args={[0.04, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial depthTest={false} color={colors.helmet} />
      </mesh>
      <mesh ref={arm} position={[0.045, 0.24, 0.01]}>
        <boxGeometry args={[0.02, 0.02, 0.1]} />
        <meshStandardMaterial depthTest={false} color={colors.jacket} />
      </mesh>
    </group>
  );
};

/** Hose line laid from a vehicle to a crew spot. */
const Hose = ({ from, to, color = '#c8b27a' }: { readonly from: Vec3; readonly to: Vec3; readonly color?: string }) => (
  <Line
    points={[[from[0], 0.05, from[2]], [(from[0] + to[0]) / 2, 0.03, (from[2] + to[2]) / 2 + 0.06], [to[0], 0.05, to[2]]]}
    color={color}
    lineWidth={2}
    depthTest={false}
  />
);

/** Droplets arcing from a crew's nozzle onto the hazard. */
const WaterArc = ({ from, to, strength, color = '#9fd8f2' }: {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly strength: number;
  readonly color?: string;
}) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const p = (clock.elapsedTime * 1.4 + index / 8) % 1;
      child.position.set(
        from[0] + (to[0] - from[0]) * p,
        from[1] + (to[1] - from[1]) * p + Math.sin(p * Math.PI) * 0.35,
        from[2] + (to[2] - from[2]) * p,
      );
      child.scale.setScalar((0.5 + p) * Math.max(0.3, strength));
    });
  });
  return (
    <group ref={ref}>
      {Array.from({ length: 8 }, (_, index) => (
        <mesh key={index}>
          <sphereGeometry args={[0.035, 6, 6]} />
          <meshStandardMaterial depthTest={false} color={color} transparent opacity={0.85} emissive={color} emissiveIntensity={0.3} />
        </mesh>
      ))}
    </group>
  );
};

/** Ground ring that fills as the incident is fixed. */
const FixProgressRing = ({ fix }: { readonly fix: number }) => {
  const color = fix >= 1 ? '#69d6a0' : fix > 0.6 ? '#b6d66a' : '#f2a65a';
  return (
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
      <mesh>
        <ringGeometry args={[0.92, 1.02, 48]} />
        <meshBasicMaterial depthTest={false} color="#10202a" transparent opacity={0.55} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {fix > 0.005 && (
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <ringGeometry args={[0.92, 1.02, 48, 1, 0, Math.PI * 2 * Math.min(1, fix)]} />
          <meshBasicMaterial depthTest={false} color={color} transparent opacity={0.95} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
};

const SANDBAGS = 18;
/** Sandbag wall laid bag by bag as the flood work progresses. */
const SandbagWall = ({ placed }: { readonly placed: number }) => (
  <group>
    {Array.from({ length: Math.min(SANDBAGS, placed) }, (_, index) => {
      const row = index < 12 ? 0 : 1;
      const i = row === 0 ? index : index - 12;
      const perRow = row === 0 ? 12 : 6;
      const angle = (i / perRow) * Math.PI * 2 + row * 0.25;
      const r = 0.78;
      return (
        <mesh key={index} position={[Math.cos(angle) * r, 0.04 + row * 0.055, Math.sin(angle) * r]} rotation={[0, -angle, 0]}>
          <boxGeometry args={[0.07, 0.05, 0.16]} />
          <meshStandardMaterial depthTest={false} color={index % 2 ? '#b99c6b' : '#a98d5e'} />
        </mesh>
      );
    })}
  </group>
);

const WorkLight = ({ position }: { readonly position: Vec3 }) => (
  <group position={position}>
    <mesh position={[0, 0.2, 0]}>
      <cylinderGeometry args={[0.012, 0.012, 0.4, 5]} />
      <meshStandardMaterial depthTest={false} color="#3b4148" />
    </mesh>
    <mesh position={[0, 0.41, 0]}>
      <boxGeometry args={[0.1, 0.05, 0.04]} />
      <meshStandardMaterial depthTest={false} color="#fff4c2" emissive="#fff4c2" emissiveIntensity={1.6} />
    </mesh>
    <pointLight position={[0, 0.4, 0]} color="#fff1c4" intensity={0.8} distance={1.8} />
  </group>
);

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
/** Progress through a slice [start, end] of the overall fix. */
const stage = (fix: number, start: number, end: number): number => clamp01((fix - start) / (end - start));

/** What every template scene receives. */
type TemplateProps = {
  readonly fix: number;
  readonly working: boolean;
  readonly resolved: boolean;
  /** Direction the crews came from (their parked vehicle), relative to the incident. */
  readonly anchor: Vec3;
};

const FireScene = ({ fix, working }: TemplateProps) => (
  // Steam grows as the fire is knocked down; the hoses are drawn per crew.
  working ? <WaterJet position={[0, 0.35, 0]} height={0.6 + fix * 0.8} color="#eef3f5" /> : null
);

const FloodScene = ({ fix, working, resolved, anchor }: TemplateProps) => (
  <>
    <SandbagWall placed={resolved ? SANDBAGS : Math.round(SANDBAGS * Math.min(1, fix * 1.3 + (working ? 0.08 : 0)))} />
    {!resolved && (
      <group position={[anchor[0] * 0.75, 0, anchor[2] * 0.75]}>
        <mesh position={[0, 0.08, 0]}>
          <boxGeometry args={[0.2, 0.14, 0.16]} />
          <meshStandardMaterial depthTest={false} color="#9fadb8" />
        </mesh>
        {working && <WaterJet position={[0, 0.15, 0]} height={0.45} />}
      </group>
    )}
  </>
);

const BEAMS = 5;
/** Barriers go up, scaffolding rises, then beams are lowered into place one by one. */
const StructuralScene = ({ fix, working, resolved }: TemplateProps) => {
  const scaffold = resolved ? 0 : 0.2 + 0.55 * stage(fix, 0, 0.35);
  const beamsDone = resolved ? BEAMS : Math.floor(stage(fix, 0.25, 1) * BEAMS);
  const lowering = stage(fix, 0.25, 1) * BEAMS - beamsDone;
  const beamY = (index: number): number => 0.1 + index * 0.06;
  return (
    <group>
      {!resolved && [0, 1, 2, 3].map((index) => {
        const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
        return <Barrier key={index} position={[Math.cos(angle) * 0.82, 0, Math.sin(angle) * 0.82]} rotation={-angle + Math.PI / 2} />;
      })}
      {scaffold > 0 && (
        <group>
          {[[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].map(([x, z]) => (
            <mesh key={`${x},${z}`} position={[x!, scaffold / 2, z!]}>
              <cylinderGeometry args={[0.012, 0.012, scaffold, 4]} />
              <meshStandardMaterial depthTest={false} color="#c9cfd4" metalness={0.4} />
            </mesh>
          ))}
          {Array.from({ length: Math.floor(scaffold / 0.18) }, (_, level) => (
            <group key={level} position={[0, 0.18 * (level + 1), 0]}>
              {[-0.3, 0.3].map((z) => (
                <mesh key={z} position={[0, 0, z]}>
                  <boxGeometry args={[0.62, 0.015, 0.015]} />
                  <meshStandardMaterial depthTest={false} color="#c9cfd4" />
                </mesh>
              ))}
              <mesh position={[0, 0.005, 0]}>
                <boxGeometry args={[0.6, 0.01, 0.6]} />
                <meshStandardMaterial depthTest={false} color="#8a7356" transparent opacity={0.85} />
              </mesh>
            </group>
          ))}
        </group>
      )}
      {Array.from({ length: beamsDone }, (_, index) => (
        <mesh key={index} position={[0, beamY(index), (index % 2 ? 0.06 : -0.06)]} rotation={[0, index % 2 ? 0 : Math.PI / 2, 0]}>
          <boxGeometry args={[0.66, 0.05, 0.07]} />
          <meshStandardMaterial depthTest={false} color="#7a8691" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {working && !resolved && beamsDone < BEAMS && (
        // The next beam swings down from the crane hook.
        <group>
          <mesh position={[0, 1.05, 0]}>
            <boxGeometry args={[0.04, 0.04, 0.04]} />
            <meshStandardMaterial depthTest={false} color="#f2c230" />
          </mesh>
          <Line points={[[0, 1.05, 0], [0, beamY(beamsDone) + (1 - lowering) * 0.7 + 0.03, 0]]} color="#2f3540" lineWidth={1} depthTest={false} />
          <mesh position={[0, beamY(beamsDone) + (1 - lowering) * 0.7, 0]} rotation={[0, beamsDone % 2 ? 0 : Math.PI / 2, 0]}>
            <boxGeometry args={[0.66, 0.05, 0.07]} />
            <meshStandardMaterial depthTest={false} color="#9aa6b0" metalness={0.5} roughness={0.5} />
          </mesh>
          <Sparks position={[0.2, beamY(Math.max(0, beamsDone - 1)), 0]} count={5} spread={0.18} />
        </group>
      )}
    </group>
  );
};

const PATIENTS = 4;
const LyingPerson = ({ position, rotation = 0 }: { readonly position: Vec3; readonly rotation?: number }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.03, 0]}>
      <boxGeometry args={[0.2, 0.04, 0.07]} />
      <meshStandardMaterial depthTest={false} color="#6b7fa0" />
    </mesh>
    <mesh position={[0.12, 0.04, 0]}>
      <sphereGeometry args={[0.035, 8, 8]} />
      <meshStandardMaterial depthTest={false} color="#e0b08c" />
    </mesh>
  </group>
);

const Stretcher = ({ loaded }: { readonly loaded: boolean }) => (
  <group>
    <mesh position={[0, 0.12, 0]}>
      <boxGeometry args={[0.26, 0.02, 0.09]} />
      <meshStandardMaterial depthTest={false} color="#f2f2ee" />
    </mesh>
    {loaded && <LyingPerson position={[0, 0.11, 0]} />}
    {[-0.17, 0.17].map((x) => (
      <group key={x} position={[x, 0, 0]}>
        <mesh position={[0, 0.1, 0]}>
          <cylinderGeometry args={[0.022, 0.026, 0.13, 6]} />
          <meshStandardMaterial depthTest={false} color="#e8f4ef" />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <sphereGeometry args={[0.03, 8, 8]} />
          <meshStandardMaterial depthTest={false} color="#e0b08c" />
        </mesh>
      </group>
    ))}
  </group>
);

/** A treatment tent goes up; stretcher teams carry patients to the ambulance one by one. */
const MedicalScene = ({ fix, working, resolved, anchor }: TemplateProps) => {
  const trips = fix * PATIENTS;
  const waiting = resolved ? 0 : Math.max(0, PATIENTS - Math.floor(trips));
  const leg = trips - Math.floor(trips);
  const carrying = leg < 0.5;
  // Out to the vehicle loaded, back to the scene empty.
  const along = carrying ? leg * 2 : 1 - (leg - 0.5) * 2;
  const from: Vec3 = [0, 0, 0];
  const to: Vec3 = [anchor[0] * 0.9, 0, anchor[2] * 0.9];
  const heading = Math.atan2(-(to[2] - from[2]), to[0] - from[0]);
  return (
    <group>
      {!resolved && (
        <group position={[-anchor[2] * 0.6, 0, anchor[0] * 0.6]}>
          <mesh position={[0, 0.14, 0]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[0.24, 0.28, 4]} />
            <meshStandardMaterial depthTest={false} color="#f4f4ef" />
          </mesh>
          <mesh position={[0, 0.2, 0.17]}>
            <boxGeometry args={[0.09, 0.025, 0.01]} />
            <meshBasicMaterial depthTest={false} color="#d9503f" />
          </mesh>
          <mesh position={[0, 0.2, 0.17]}>
            <boxGeometry args={[0.025, 0.09, 0.01]} />
            <meshBasicMaterial depthTest={false} color="#d9503f" />
          </mesh>
        </group>
      )}
      {Array.from({ length: waiting }, (_, index) => {
        const angle = index * 1.7 + 0.4;
        return <LyingPerson key={index} position={[Math.cos(angle) * 0.25, 0, Math.sin(angle) * 0.25]} rotation={angle} />;
      })}
      {working && !resolved && (
        <group position={[from[0] + (to[0] - from[0]) * along, 0, from[2] + (to[2] - from[2]) * along]} rotation={[0, heading, 0]}>
          <Stretcher loaded={carrying} />
        </group>
      )}
    </group>
  );
};

const STREETLIGHTS = 6;
/** Crew works the cabinet; streetlights around the scene come back one by one. */
const PowerScene = ({ fix, working, resolved }: TemplateProps) => {
  const lit = resolved ? STREETLIGHTS : Math.floor(fix * (STREETLIGHTS + 1));
  return (
    <group>
      <group position={[0.18, 0, -0.12]}>
        <mesh position={[0, 0.13, 0]}>
          <boxGeometry args={[0.2, 0.26, 0.14]} />
          <meshStandardMaterial depthTest={false} color="#7d8a7a" />
        </mesh>
        <mesh position={[0, 0.2, 0.072]}>
          <boxGeometry args={[0.05, 0.05, 0.005]} />
          <meshBasicMaterial depthTest={false} color={fix >= 0.85 || resolved ? '#69d6a0' : '#f07878'} />
        </mesh>
        {working && !resolved && fix < 0.85 && <Sparks position={[0, 0.2, 0.08]} count={6} spread={0.2} />}
      </group>
      {Array.from({ length: STREETLIGHTS }, (_, index) => {
        const angle = (index / STREETLIGHTS) * Math.PI * 2 + 0.5;
        const on = index < lit;
        return (
          <group key={index} position={[Math.cos(angle) * 1.3, 0, Math.sin(angle) * 1.3]}>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.012, 0.016, 0.5, 5]} />
              <meshStandardMaterial depthTest={false} color="#3b4148" />
            </mesh>
            <mesh position={[0, 0.51, 0]}>
              <sphereGeometry args={[0.04, 8, 8]} />
              <meshStandardMaterial depthTest={false} color={on ? '#fff1b8' : '#4a4f55'} emissive={on ? '#ffe28a' : '#000000'} emissiveIntensity={on ? 2 : 0} />
            </mesh>
            {on && <pointLight position={[0, 0.48, 0]} color="#ffe6a0" intensity={0.5} distance={1.1} />}
          </group>
        );
      })}
    </group>
  );
};

/** Dig a pit, lower in the new pipe, backfill and patch the road. */
const WaterScene = ({ fix, working, resolved, anchor }: TemplateProps) => {
  const dig = stage(fix, 0, 0.3);
  const pipe = stage(fix, 0.3, 0.6);
  const fill = resolved ? 1 : stage(fix, 0.6, 1);
  const pitRadius = 0.06 + 0.26 * dig;
  const spoil = 0.25 * dig * (1 - fill);
  const geyser = resolved ? 0 : (1 - stage(fix, 0, 0.6)) * 0.9;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
        <circleGeometry args={[pitRadius, 20]} />
        <meshBasicMaterial depthTest={false} color={fill > 0 ? (fill >= 1 ? '#3d444b' : '#5b4a3a') : '#241c15'} transparent opacity={fill >= 1 ? 0.9 : 1} />
      </mesh>
      {pipe > 0 && fill < 1 && (
        <mesh position={[0, 0.04 + (1 - pipe) * 0.45, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.045, 0.045, 0.5, 12]} />
          <meshStandardMaterial depthTest={false} color="#4a7fd1" metalness={0.3} />
        </mesh>
      )}
      {spoil > 0.01 && (
        <mesh position={[-anchor[2] * 0.45, 0, anchor[0] * 0.45]}>
          <sphereGeometry args={[spoil, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial depthTest={false} color="#6f5a42" roughness={1} />
        </mesh>
      )}
      {geyser > 0.05 && <WaterJet position={[0, 0.05, 0]} height={geyser} />}
      {working && !resolved && <Debris position={[0, 0, 0]} count={3} spread={0.2} color="#5b4a3a" />}
    </group>
  );
};

/** A tow truck hooks the wreck and drags it clear while crews sweep the debris. */
const TrafficScene = ({ fix, working, resolved, anchor }: TemplateProps) => {
  const tow = stage(fix, 0.45, 1);
  const truck: Vec3 = [anchor[0] * 0.95, 0, anchor[2] * 0.95];
  const heading = Math.atan2(-(truck[2]), truck[0]);
  const wreck: Vec3 = [truck[0] * tow * 0.75, 0, truck[2] * tow * 0.75];
  return (
    <group>
      {!resolved && (
        <group position={truck} rotation={[0, heading, 0]}>
          <mesh position={[0.12, 0.15, 0]}>
            <boxGeometry args={[0.16, 0.2, 0.2]} />
            <meshStandardMaterial depthTest={false} color="#f2c230" />
          </mesh>
          <mesh position={[-0.08, 0.08, 0]}>
            <boxGeometry args={[0.3, 0.06, 0.2]} />
            <meshStandardMaterial depthTest={false} color="#3b4148" />
          </mesh>
          <mesh position={[-0.18, 0.2, 0]} rotation={[0, 0, 0.7]}>
            <boxGeometry args={[0.26, 0.025, 0.025]} />
            <meshStandardMaterial depthTest={false} color="#c9cfd4" />
          </mesh>
          <mesh name="lightbar" position={[0.12, 0.27, 0]}>
            <boxGeometry args={[0.08, 0.025, 0.12]} />
            <meshStandardMaterial depthTest={false} color="#f2a65a" emissive="#f2a65a" emissiveIntensity={1.2} />
          </mesh>
        </group>
      )}
      {!resolved && tow < 1 && (
        <group position={wreck} rotation={[0, heading + 0.5, tow > 0 ? 0.25 : 0]}>
          <mesh position={[0, 0.09, 0]}>
            <boxGeometry args={[0.3, 0.11, 0.16]} />
            <meshStandardMaterial depthTest={false} color="#8f3f3f" roughness={0.8} />
          </mesh>
          <mesh position={[-0.02, 0.17, 0]} rotation={[0.2, 0, 0.1]}>
            <boxGeometry args={[0.15, 0.06, 0.14]} />
            <meshStandardMaterial depthTest={false} color="#4a565e" />
          </mesh>
        </group>
      )}
      {tow > 0 && tow < 1 && (
        <Line points={[[truck[0], 0.2, truck[2]], [wreck[0], 0.12, wreck[2]]]} color="#2f3540" lineWidth={1.2} depthTest={false} />
      )}
      {!resolved && <Debris position={[0, 0, 0]} count={Math.max(0, Math.round(6 * (1 - stage(fix, 0, 0.7))))} spread={0.35} color="#9aa6b0" />}
      {working && !resolved && fix > 0.9 && <Sparks position={[0, 0.02, 0]} count={3} spread={0.1} />}
    </group>
  );
};

const QUEUE = 12;
/** Boxes are unloaded onto a table; the queue of people collecting them shrinks. */
const SupplyScene = ({ fix, resolved, anchor }: TemplateProps) => {
  const boxes = resolved ? 2 : Math.max(2, Math.round(10 * Math.min(1, 0.3 + fix * 1.4)) - Math.round(fix * 6));
  const queue = resolved ? 0 : Math.round(QUEUE * (1 - fix));
  const table: Vec3 = [anchor[0] * 0.55, 0, anchor[2] * 0.55];
  const away = Math.atan2(-table[2], -table[0]);
  return (
    <group>
      <group position={table}>
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[0.36, 0.025, 0.14]} />
          <meshStandardMaterial depthTest={false} color="#8a7356" />
        </mesh>
        {Array.from({ length: boxes }, (_, index) => (
          <mesh key={index} position={[-0.14 + (index % 5) * 0.07, 0.15 + Math.floor(index / 5) * 0.06, 0]}>
            <boxGeometry args={[0.06, 0.055, 0.06]} />
            <meshStandardMaterial depthTest={false} color={index % 2 ? '#c9a46a' : '#b48f57'} />
          </mesh>
        ))}
      </group>
      {Array.from({ length: queue }, (_, index) => {
        // A line of people leading away from the table, shortest at the front.
        const distance = 0.28 + index * 0.1;
        const sway = Math.sin(index * 1.9) * 0.05;
        return (
          <group key={index} position={[table[0] + Math.cos(away) * distance + sway, 0, table[2] + Math.sin(away) * distance - sway]}>
            <mesh position={[0, 0.1, 0]}>
              <cylinderGeometry args={[0.028, 0.034, 0.17, 6]} />
              <meshStandardMaterial depthTest={false} color={['#6b7fa0', '#a0566b', '#5a8a6b', '#8a7b66'][index % 4] ?? '#6b7fa0'} />
            </mesh>
            <mesh position={[0, 0.22, 0]}>
              <sphereGeometry args={[0.032, 8, 8]} />
              <meshStandardMaterial depthTest={false} color="#e0b08c" />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

const GenericScene = ({ fix, working, resolved, anchor }: TemplateProps) => (
  resolved ? null : (
    <>
      <WorkLight position={[anchor[0] * 0.55, 0, anchor[2] * 0.55 + 0.25]} />
      {working && <Sparks position={[0, 0.12, 0]} count={6} spread={0.25} />}
      <Debris position={[0, 0, 0]} count={Math.max(0, Math.round(6 * (1 - fix)))} spread={0.35} color="#6f5d43" />
    </>
  )
);

const TEMPLATE_SCENES: Record<ResponseTemplate, (props: TemplateProps) => ReactElement | null> = {
  fire: FireScene,
  flood: FloodScene,
  structural: StructuralScene,
  medical: MedicalScene,
  power: PowerScene,
  water: WaterScene,
  traffic: TrafficScene,
  supply: SupplyScene,
  generic: GenericScene,
};

/** Where crews come from when none is on scene any more (live crews have driven home). */
const DEFAULT_ANCHOR: Vec3 = [0.8, 0, 0.8];

const ResponseScene3D = ({ scene }: { readonly scene: ResponseScene }) => {
  const [wx, wz] = world(scene.tile.x, scene.tile.y);
  const resolved = scene.phase === 'resolved';
  const working = scene.crews.some((crew) => crew.state === 'working' && crew.onSceneMs >= CREW_WALK_MS);
  const onScene = scene.crews.filter((crew) => crew.state !== 'enroute');
  const anchor = onScene[0] ? parkedOffset(onScene[0], scene.tile) : DEFAULT_ANCHOR;
  const showRing = !resolved && (scene.crews.length > 0 || scene.fix > 0);
  const Template = TEMPLATE_SCENES[scene.template];
  const showTemplate = onScene.length > 0 || resolved || scene.fix > 0;

  return (
    <group position={[wx, 0, wz]}>
      {showRing && <FixProgressRing fix={scene.fix} />}

      {onScene.map((crew, crewIndex) => {
        const parked = parkedOffset(crew, scene.tile);
        const count = CREW_PER_UNIT[crew.unitType];
        return (
          <group key={crew.vehicleId}>
            {Array.from({ length: count }, (_, index) => {
              const slot = crewSlot(parked, index, count, crewIndex, onScene.length);
              const active = crew.state === 'working' && crew.onSceneMs >= CREW_WALK_MS;
              return (
                <group key={index}>
                  <CrewMember
                    from={parked}
                    to={slot}
                    onSceneMs={crew.onSceneMs}
                    arrivalMs={crew.arrivalMs}
                    unitType={crew.unitType}
                    seed={crewIndex * 3 + index}
                    done={crew.state === 'done'}
                  />
                  {active && scene.template === 'fire' && index < 2 && (
                    <>
                      <Hose from={parked} to={slot} />
                      <WaterArc from={[slot[0], 0.25, slot[2]]} to={[0, 0.35, 0]} strength={scene.hazard} />
                    </>
                  )}
                  {active && (scene.template === 'flood' || scene.template === 'water') && index === 0 && (
                    <Hose from={[0, 0, 0]} to={parked} color="#3d4a56" />
                  )}
                  {active && scene.template === 'power' && index === 0 && (
                    <Hose from={parked} to={[0.18, 0, -0.12]} color="#1d2328" />
                  )}
                </group>
              );
            })}
          </group>
        );
      })}

      {/* Staging: cones go down as soon as the first crew is out of the vehicle. */}
      {onScene.length > 0 && !resolved && scene.template !== 'structural' && (
        <group>
          {[0, 1, 2, 3, 4, 5].map((index) => {
            const angle = (index / 6) * Math.PI * 2 + 0.3;
            return <Cone key={index} position={[Math.cos(angle) * 1.12, 0, Math.sin(angle) * 1.12]} />;
          })}
        </group>
      )}

      {showTemplate && <Template fix={scene.fix} working={working} resolved={resolved} anchor={anchor} />}

    </group>
  );
};

const ResponseVisuals3D = ({ scenes }: { readonly scenes: readonly ResponseScene[] }) => (
  <group>
    {scenes.map((scene) => (scene.phase === 'idle' || scene.phase === 'inspect' || scene.phase === 'resolved'
      ? null
      : <ResponseScene3D key={scene.incidentId} scene={scene} />))}
  </group>
);

const SEVERITY_PRIORITY: Record<string, number> = { critical: 3, high: 2, moderate: 1, low: 0 };

export const IncidentVisuals3D = (props: Props) => {
  const registry = useMemo(() => new Map<string, LabelEntry>(), []);
  return (
  <LabelRegistry.Provider value={registry}>
    <LabelLayout registry={registry} />
    {props.incidents.map((incident) => {
      const visual = visualForIncident(incident);
      const [wx, wz] = world(visual.tile.x, visual.tile.y);
      const building = buildingAt(visual.tile.x, visual.tile.y);
      const height = building ? buildingForm(building).height : 1;
      const alert = ALERT_COLORS[incident.severity] ?? '#f07878';
      const where = `${DISTRICT_LABELS[incident.district] ?? incident.district} · ${visual.tile.x},${visual.tile.y}`;
      const what = truncate(visual.spec?.summary ?? incident.summary, 46);
      const beaconHeight = Math.max(4.2, height + 2.2);
      // Fire, water and damage shrink as crews work the incident down.
      const response = props.responseScenes?.find((scene) => scene.incidentId === incident.id);
      const responding = response !== undefined && response.phase !== 'idle' && response.phase !== 'inspect';
      const hazardScale = responding ? 0.1 + 0.9 * response.hazard : 1;
      const status = responding ? responseStatusText(response) : null;

      return (
        <group key={`${visual.kind}-${incident.id}`} position={[wx, 0, wz]}>
          <AttentionBeacon color={alert} height={beaconHeight} />
          <group scale={scaleFor(visual.kind) * (0.88 + visual.intensity * 0.24) * hazardScale}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
              <ringGeometry args={[0.72, 0.86, 40]} />
              <meshBasicMaterial depthTest={false} color={alert} transparent opacity={0.38} side={THREE.DoubleSide} />
            </mesh>
            <pointLight position={[0, 0.4, 0]} color={alert} intensity={0.45} distance={2.4} />
          {visual.kind === 'flood-lane' && (
            <>
              {CITY.roads
                .filter((road) => Math.abs(road.x - visual.tile.x) + Math.abs(road.y - visual.tile.y) <= 2 && road.terrain !== 'bridge')
                .slice(0, 12)
                .map((road) => {
                  const [rx, rz] = world(road.x, road.y);
                  return <WaterSurface key={`${road.x},${road.y}`} position={[rx - wx, 0.08, rz - wz]} radius={0.48} opacity={0.45} />;
                })}
              <WaterSurface position={[0, 0.085, 0]} radius={0.54} opacity={0.62} />
              <Ripples />
              <Foam radius={0.5} />
              {CITY.buildings
                .filter((item) => Math.abs(item.x - visual.tile.x) + Math.abs(item.y - visual.tile.y) <= 3)
                .slice(0, 8)
                .map((item) => {
                  const [bx, bz] = world(item.x, item.y);
                  return (
                    <mesh key={`wet-${item.id}`} rotation={[-Math.PI / 2, 0, 0]} position={[bx - wx, 0.07, bz - wz]}>
                      <ringGeometry args={[0.4, 0.56, 20]} />
                      <meshBasicMaterial depthTest={false} color="#3f97c2" transparent opacity={0.3} side={THREE.DoubleSide} />
                    </mesh>
                  );
                })}
            </>
          )}

          {visual.kind === 'bridge-pier-scour' && (
            <>
              <WaterSurface position={[0, 0.08, 0]} radius={0.56} opacity={0.6} />
              <mesh position={[0, 0.065, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.32, 22]} />
                <meshStandardMaterial depthTest={false} color="#8a7b66" transparent opacity={0.75} />
              </mesh>
              <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.2, 20]} />
                <meshStandardMaterial depthTest={false} color="#5f5140" transparent opacity={0.8} />
              </mesh>
              <mesh position={[-0.18, 0.24, 0]} rotation={[0, 0, -0.26]}>
                <boxGeometry args={[0.15, 0.48, 0.15]} />
                <meshStandardMaterial depthTest={false} color="#6b6259" />
              </mesh>
              <Debris position={[0.1, 0, 0.16]} count={9} spread={0.45} color="#746453" />
              <WaterJet position={[-0.22, 0.12, 0.05]} height={0.6} />
              <Cone position={[-0.5, 0, 0.35]} />
              <Cone position={[0.5, 0, 0.35]} />
            </>
          )}

          {visual.kind === 'storm-drain-blockage' && (
            <>
              <WaterSurface position={[0, 0.075, 0]} radius={0.5} opacity={0.55 + visual.intensity * 0.15} />
              <Ripples radius={0.34} />
              <Grate position={[0, 0, 0]} />
              <Debris position={[0, 0.08, 0]} count={9} spread={0.3} color="#6f5d43" />
              <Drips position={[0.1, 0.2, 0]} count={6} width={0.22} />
              <Cone position={[-0.45, 0, 0.3]} />
              <Cone position={[0.45, 0, 0.3]} />
            </>
          )}

          {visual.kind === 'basement-flooding' && (
            <>
              <WaterSurface position={[0, 0.075, 0.1]} radius={0.5} opacity={0.65} />
              <Ripples radius={0.36} />
              {[0, 1, 2, 3, 4].map((step) => (
                <mesh key={step} position={[0, 0.04 + step * 0.045, 0.32 - step * 0.07]}>
                  <boxGeometry args={[0.34 - step * 0.05, 0.04, 0.08]} />
                  <meshStandardMaterial depthTest={false} color="#8d98a1" />
                </mesh>
              ))}
              <WaterJet position={[0, 0.14, 0.24]} height={0.6} />
              <Drips position={[0, 0.3, 0.3]} count={5} width={0.18} />
              <mesh position={[0, height + 0.14, 0]}>
                <boxGeometry args={[0.48, 0.17, 0.05]} />
                <meshStandardMaterial depthTest={false} color="#7bb7e8" emissive="#3f97c2" emissiveIntensity={0.7} />
              </mesh>
            </>
          )}

          {visual.kind === 'reservoir-overflow' && (
            <>
              <WaterSurface position={[0, height + 0.05, 0]} radius={0.46} opacity={0.75} />
              <mesh position={[0.31, height * 0.55, 0]} rotation={[0, 0, -0.08]}>
                <planeGeometry args={[0.14, height * 0.92]} />
                <meshStandardMaterial depthTest={false} color="#8fd0ef" transparent opacity={0.78} side={THREE.DoubleSide} />
              </mesh>
              <Drips position={[0.33, height * 0.95, 0]} count={7} width={0.2} />
              <WaterSurface position={[0.18, 0.075, 0]} radius={0.58} opacity={0.6} />
              <Ripples radius={0.42} />
              <Foam radius={0.5} />
            </>
          )}

          {visual.kind === 'tunnel-seepage' && (
            <>
              <mesh position={[0, height * 0.35, 0.42]}>
                <boxGeometry args={[0.46, 0.54, 0.07]} />
                <meshStandardMaterial depthTest={false} color="#26323a" />
              </mesh>
              <mesh position={[0, height * 0.35, 0.46]}>
                <planeGeometry args={[0.34, 0.42]} />
                <meshBasicMaterial depthTest={false} color="#18232a" />
              </mesh>
              <Drips position={[0, height * 0.6, 0.47]} count={8} width={0.2} />
              <WaterSurface position={[0, 0.075, 0.3]} radius={0.44} opacity={0.65} />
              <Ripples radius={0.32} />
              <Barrier position={[-0.42, 0, 0.44]} />
              <Barrier position={[0.42, 0, 0.44]} />
            </>
          )}

          {visual.kind === 'barrier-buckle' && (
            <>
              <WaterSurface position={[0.42, 0.075, 0]} radius={0.56} opacity={0.62} />
              <Ripples radius={0.4} />
              <Barrier position={[-0.26, 0, 0]} />
              <Barrier position={[0.32, 0, 0]} bent />
              <WaterJet position={[0.44, 0.12, 0]} height={0.55} />
              <Debris position={[0.32, 0, 0.2]} count={7} spread={0.32} color="#746453" />
              <Cone position={[-0.55, 0, 0.3]} />
              <Cone position={[0.55, 0, 0.3]} />
            </>
          )}

          {visual.kind === 'warehouse-fire' && (
            <>
              <HazardPerimeter radius={0.58} />
              <SootAndWindows height={height} />
              <mesh position={[0, 0.3, 0.42]}>
                <boxGeometry args={[0.46, 0.44, 0.14]} />
                <meshStandardMaterial depthTest={false} color="#26323a" />
              </mesh>
              <mesh position={[0, 0.3, 0.5]}>
                <planeGeometry args={[0.36, 0.32]} />
                <meshBasicMaterial depthTest={false} color="#1a2127" />
              </mesh>
              <Flames position={[0, Math.max(0.55, height * 0.45), 0.48]} scale={1.25} count={6} />
              {[-0.25, 0, 0.25].map((offset) => (
                <group key={offset}>
                  <mesh position={[offset, 0.07, 0.62]}>
                    <boxGeometry args={[0.15, 0.13, 0.15]} />
                    <meshStandardMaterial depthTest={false} color="#b09d85" />
                  </mesh>
                  <Flames position={[offset, 0.16, 0.62]} scale={0.35} count={1} />
                </group>
              ))}
              <DenseSmoke position={[0.1, height, 0]} enabled={props.smokeEnabled} heavy />
              <FlickerLight position={[0, 0.8, 0.3]} />
            </>
          )}

          {visual.kind === 'apartment-fire' && (
            <>
              <HazardPerimeter radius={0.55} />
              <SootAndWindows height={height} />
              <Flames position={[0, height * 0.64, 0.45]} scale={0.7} count={4} />
              <DenseSmoke position={[0, height + 0.05, 0]} enabled={props.smokeEnabled} heavy />
              <Crowd position={[0.62, 0, 0.6]} count={6} alarm />
              <FlickerLight position={[0, height * 0.7, 0.25]} />
            </>
          )}

          {visual.kind === 'factory-chimney-fire' && (
            <>
              <mesh position={[0.22, height + 0.3, 0]}>
                <cylinderGeometry args={[0.11, 0.14, 0.6, 8]} />
                <meshStandardMaterial depthTest={false} color="#9a6a55" emissive="#ff5d3d" emissiveIntensity={1.1} />
              </mesh>
              <mesh position={[0.22, height + 0.3, 0.12]}>
                <planeGeometry args={[0.12, 0.5]} />
                <meshBasicMaterial depthTest={false} color="#ff7a4a" transparent opacity={0.65} />
              </mesh>
              <Flames position={[0.22, height + 0.62, 0]} scale={0.65} count={3} />
              <Sparks position={[0.22, height + 0.66, 0]} count={11} spread={0.6} />
              <DenseSmoke position={[0.22, height + 0.68, 0]} enabled={props.smokeEnabled} heavy />
              <SootAndWindows height={height} />
              <HazardPerimeter radius={0.52} />
              <FlickerLight position={[0.22, height + 0.45, 0]} intensity={2} distance={4.2} />
            </>
          )}

          {visual.kind === 'substation-fire' && (
            <>
              <HazardPerimeter radius={0.62} />
              <mesh position={[0, height * 0.3, 0]}>
                <boxGeometry args={[0.55, height * 0.6, 0.45]} />
                <meshStandardMaterial color="#26323a" />
              </mesh>
              {[-0.18, 0.18].map((offset) => (
                <group key={offset}>
                  <mesh position={[offset, height * 0.35, 0.25]}>
                    <cylinderGeometry args={[0.1, 0.1, height * 0.5, 8]} />
                    <meshStandardMaterial color="#4a565e" emissive="#f2703d" emissiveIntensity={0.8} />
                  </mesh>
                  {[0.25, 0.38, 0.51].map((y) => (
                    <mesh key={y} position={[offset, height * y, 0.31]}>
                      <boxGeometry args={[0.14, 0.015, 0.02]} />
                      <meshStandardMaterial color="#ff9a4a" emissive="#ff7a3d" emissiveIntensity={1.1} />
                    </mesh>
                  ))}
                </group>
              ))}
              <Line points={[[-0.38, height * 0.78, 0.32], [-0.18, height * 0.64, 0.34], [-0.26, height * 0.6, 0.36], [0.12, height * 0.5, 0.34], [0.04, height * 0.46, 0.36], [0.36, height * 0.66, 0.34]]} color="#bfe8ff" lineWidth={2.4} />
              <Line points={[[0.3, height * 0.8, 0.32], [0.16, height * 0.68, 0.34], [0.24, height * 0.64, 0.36], [-0.1, height * 0.54, 0.34]]} color="#ffe4a3" lineWidth={1.6} />
              <Sparks position={[0, height * 0.55, 0.3]} count={14} spread={0.55} />
              <Flames position={[0, 0.2, 0.3]} scale={0.95} count={5} />
              <Debris position={[0.2, 0, 0.4]} count={8} spread={0.4} color="#4a4139" />
              <DenseSmoke position={[0.1, height + 0.1, 0]} enabled={props.smokeEnabled} heavy />
              <FlickerLight position={[0, 0.9, 0.2]} color="#bfe8ff" intensity={1.8} />
            </>
          )}

          {visual.kind === 'market-stall-fire' && (
            <>
              <HazardPerimeter radius={0.6} />
              {[-0.3, 0, 0.3].map((offset, index) => (
                <group key={offset}>
                  <mesh position={[offset, 0.22, 0.28]}>
                    <boxGeometry args={[0.28, 0.3, 0.24]} />
                    <meshStandardMaterial color={index === 1 ? '#8f4a32' : '#9fb6bd'} />
                  </mesh>
                  <mesh position={[offset, 0.44, 0.3]} rotation={[0, 0, index === 1 ? -0.12 : 0.1]}>
                    <boxGeometry args={[0.32, 0.03, 0.28]} />
                    <meshStandardMaterial color={index === 1 ? '#f07878' : '#d96f4a'} />
                  </mesh>
                  <mesh position={[offset - 0.06, 0.08, 0.42]}>
                    <boxGeometry args={[0.08, 0.08, 0.08]} />
                    <meshStandardMaterial color="#b09d85" />
                  </mesh>
                  <mesh position={[offset + 0.06, 0.08, 0.42]}>
                    <boxGeometry args={[0.08, 0.08, 0.08]} />
                    <meshStandardMaterial color="#b09d85" />
                  </mesh>
                  <Flames position={[offset, 0.3, 0.42]} scale={0.55} count={3} />
                  <Sparks position={[offset, 0.45, 0.4]} count={5} spread={0.2} />
                </group>
              ))}
              <Debris position={[0, 0, 0.48]} count={10} spread={0.45} color="#8a6a3c" />
              <DenseSmoke position={[0, 0.9, 0]} enabled={props.smokeEnabled} />
              <Crowd position={[0.75, 0, 0.62]} count={6} alarm />
              <FlickerLight position={[0, 0.6, 0.3]} />
            </>
          )}

          {visual.kind === 'parkland-wildfire' && (
            <>
              <HazardPerimeter radius={0.78} />
              {([[-0.38, 0.12], [-0.12, -0.2], [0.18, 0.18], [0.42, -0.08]] as const).map(([x, z], index) => (
                <group key={index} position={[x, 0, z]}>
                  <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <circleGeometry args={[0.22, 14]} />
                    <meshStandardMaterial color="#4a4035" transparent opacity={0.75} />
                  </mesh>
                  <mesh position={[0, 0.3, 0]}>
                    <coneGeometry args={[0.19, 0.6, 6]} />
                    <meshStandardMaterial color={index % 2 ? '#334f3a' : '#3f5f45'} />
                  </mesh>
                  <mesh position={[0, 0.22, 0.02]}>
                    <coneGeometry args={[0.14, 0.42, 6]} />
                    <meshStandardMaterial color="#5f3f2e" transparent opacity={0.85} />
                  </mesh>
                  <Flames position={[0, 0.14, 0]} scale={0.6} count={3} />
                  <Sparks position={[0, 0.4, 0]} count={5} spread={0.22} />
                </group>
              ))}
              <Line points={[[-0.55, 0.05, 0.35], [-0.2, 0.05, 0.42], [0.2, 0.05, 0.36], [0.55, 0.05, 0.42]]} color="#f2a65a" lineWidth={2} dashed dashSize={0.12} gapSize={0.08} />
              <Debris position={[0, 0, 0.35]} count={11} spread={0.5} color="#5f5140" />
              <DenseSmoke position={[0, 1, 0]} enabled={props.smokeEnabled} heavy />
              <Crowd position={[-0.75, 0, 0.45]} count={4} alarm />
              <FlickerLight position={[0, 0.7, 0]} />
            </>
          )}

          {visual.kind === 'hospital-wing-fire' && (
            <>
              <HazardPerimeter radius={0.66} />
              <SootAndWindows height={height} />
              {[-0.22, 0, 0.22].map((offset, index) => (
                <group key={offset}>
                  <Flames position={[offset, height * 0.64, 0.45]} scale={0.65} count={3} />
                  <Sparks position={[offset, height * 0.7, 0.46]} count={5} spread={0.2} />
                  {index === 1 && <DenseSmoke position={[offset, height * 0.72, 0.46]} enabled={props.smokeEnabled} />}
                </group>
              ))}
              <mesh position={[0, 0.24, 0.5]}>
                <boxGeometry args={[0.44, 0.16, 0.24]} />
                <meshStandardMaterial color="#eaf2f4" />
              </mesh>
              <Line points={[[-0.08, 0.3, 0.63], [0.08, 0.3, 0.63]]} color="#ff5d5d" lineWidth={2} />
              <Line points={[[0, 0.22, 0.63], [0, 0.38, 0.63]]} color="#ff5d5d" lineWidth={2} />
              <DenseSmoke position={[0, height + 0.05, 0.2]} enabled={props.smokeEnabled} heavy />
              <Crowd position={[0.75, 0, 0.62]} count={7} alarm />
              <FlickerLight position={[0, height * 0.7, 0.2]} />
            </>
          )}

          {visual.kind === 'ambulance-backlog' && (
            <>
              <mesh position={[0, height * 0.32, 0.42]}>
                <boxGeometry args={[0.54, 0.38, 0.06]} />
                <meshStandardMaterial color="#26323a" />
              </mesh>
              <mesh position={[0, height * 0.42, 0.46]}>
                <planeGeometry args={[0.38, 0.1]} />
                <meshBasicMaterial color="#eaf2f4" />
              </mesh>
              {[0, 1, 2].map((index) => (
                <group key={index} position={[(index - 1) * 0.37, 0, 0.75 + (index % 2) * 0.13]} rotation={[0, (index - 1) * 0.16, 0]}>
                  <mesh position={[0, 0.14, 0]}>
                    <boxGeometry args={[0.38, 0.22, 0.24]} />
                    <meshStandardMaterial color="#eaf2f4" />
                  </mesh>
                  <mesh position={[-0.1, 0.22, 0.13]}>
                    <boxGeometry args={[0.12, 0.12, 0.02]} />
                    <meshStandardMaterial color="#4a565e" />
                  </mesh>
                  <Line points={[[0.04, 0.16, 0.14], [0.04, 0.26, 0.14]]} color="#ff5d5d" lineWidth={1.8} />
                  <Line points={[[-0.01, 0.21, 0.14], [0.09, 0.21, 0.14]]} color="#ff5d5d" lineWidth={1.8} />
                  <mesh position={[0, 0.3, 0]}>
                    <boxGeometry args={[0.1, 0.035, 0.09]} />
                    <meshStandardMaterial color={index % 2 === 0 ? '#7bb7e8' : '#f07878'} emissive={index % 2 === 0 ? '#7bb7e8' : '#f07878'} emissiveIntensity={1.4} />
                  </mesh>
                  {[-0.12, 0.12].map((offset) => (
                    <mesh key={offset} position={[offset, 0.05, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
                      <cylinderGeometry args={[0.045, 0.045, 0.03, 8]} />
                      <meshStandardMaterial color="#171d24" />
                    </mesh>
                  ))}
                </group>
              ))}
              <Line points={[[-0.55, 0.06, 1.0], [-0.2, 0.06, 0.92], [0.2, 0.06, 0.96], [0.55, 0.06, 1.0]]} color="#f2a65a" lineWidth={1.6} dashed dashSize={0.1} gapSize={0.07} />
              <Crowd position={[0.2, 0, 0.35]} count={6} alarm />
              <mesh position={[0.5, 0.12, 0.4]}>
                <boxGeometry args={[0.3, 0.08, 0.16]} />
                <meshStandardMaterial color="#dfe8ea" />
              </mesh>
            </>
          )}

          {visual.kind === 'clinic-blackout' && (
            <>
              <mesh position={[0, height * 0.5, 0.43]}>
                <planeGeometry args={[0.76, height]} />
                <meshBasicMaterial color="#0a1018" transparent opacity={0.85} depthTest={false} />
              </mesh>
              <SootAndWindows height={height} glow={false} />
              {[-0.24, 0, 0.24].map((offset) => (
                <mesh key={offset} position={[offset, height * 0.55, 0.46]}>
                  <planeGeometry args={[0.1, 0.14]} />
                  <meshBasicMaterial color="#141d26" transparent opacity={0.9} depthTest={false} />
                </mesh>
              ))}
              {[-0.22, 0.22].map((offset) => (
                <group key={offset}>
                  <mesh position={[offset, height * 0.45, 0.47]}>
                    <boxGeometry args={[0.11, 0.08, 0.03]} />
                    <meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.4} />
                  </mesh>
                  <Line points={[[offset, height * 0.45, 0.48], [offset, height * 0.22, 0.48]]} color="#ff5d5d" lineWidth={0.8} transparent opacity={0.4} />
                </group>
              ))}
              <mesh position={[0.42, 0.22, 0.22]}>
                <boxGeometry args={[0.2, 0.38, 0.2]} />
                <meshStandardMaterial color="#7bb7e8" emissive="#3f97c2" emissiveIntensity={0.4} />
              </mesh>
              <mesh position={[0.42, 0.44, 0.22]}>
                <sphereGeometry args={[0.04, 8, 8]} />
                <meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.6} />
              </mesh>
              <Line points={[[0.42, 0.36, 0.22], [0.2, 0.2, 0.42]]} color="#5c6870" lineWidth={1.2} />
              <FlickerLight position={[0, height * 0.4, 0.3]} color="#ff5d5d" intensity={0.9} />
            </>
          )}

          {visual.kind === 'heatstroke-cluster' && (
            <>
              <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.5, 24]} />
                <meshStandardMaterial color="#f2c46a" transparent opacity={0.22} />
              </mesh>
              <mesh position={[0, 0.46, -0.2]} rotation={[0, 0, Math.PI / 2]}>
                <coneGeometry args={[0.45, 0.72, 3]} />
                <meshStandardMaterial color="#8fbf83" transparent opacity={0.72} side={THREE.DoubleSide} />
              </mesh>
              {[-0.42, 0.42].map((offset) => (
                <mesh key={offset} position={[offset, 0.22, -0.2]}>
                  <cylinderGeometry args={[0.02, 0.025, 0.42, 6]} />
                  <meshStandardMaterial color="#6b6259" />
                </mesh>
              ))}
              <Crowd position={[0, 0, 0.1]} count={5} alarm />
              {[-0.22, 0, 0.22].map((offset) => (
                <group key={offset} position={[offset, 0, 0.1]}>
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
                    <ringGeometry args={[0.09, 0.13, 16]} />
                    <meshBasicMaterial color="#f2a65a" transparent opacity={0.95} side={THREE.DoubleSide} />
                  </mesh>
                  <Line points={[[offset - 0.045, 0.1, 0.02], [offset + 0.045, 0.1, 0.02]]} color="#eaf2f4" lineWidth={1.6} />
                  <Line points={[[offset, 0.055, 0.02], [offset, 0.145, 0.02]]} color="#eaf2f4" lineWidth={1.6} />
                </group>
              ))}
              <mesh position={[-0.5, 0.1, 0.35]}>
                <boxGeometry args={[0.14, 0.18, 0.12]} />
                <meshStandardMaterial color="#7bb7e8" />
              </mesh>
              <Line points={[[-0.44, 0.18, 0.42], [-0.44, 0.28, 0.42]]} color="#eaf2f4" lineWidth={1.4} />
              <Crowd position={[0.72, 0, 0.48]} count={2} />
              <pointLight position={[0, 1.2, 0]} color="#ffd08a" intensity={0.7} distance={3} />
            </>
          )}

          {visual.kind === 'market-contamination' && (
            <>
              <mesh position={[0, 0.08, 0.15]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.46, 24]} />
                <meshStandardMaterial color="#6f8a6a" transparent opacity={0.65} />
              </mesh>
              <mesh position={[0, 0.2, 0.1]}>
                <boxGeometry args={[0.52, 0.34, 0.36]} />
                <meshStandardMaterial color="#9fb6bd" />
              </mesh>
              <mesh position={[0, 0.42, 0.1]}>
                <boxGeometry args={[0.56, 0.04, 0.4]} />
                <meshStandardMaterial color="#e8c46a" />
              </mesh>
              <Line points={[[-0.2, 0.12, 0.32], [0.2, 0.36, 0.32]]} color="#f07878" lineWidth={2.6} />
              <Line points={[[0.2, 0.12, 0.32], [-0.2, 0.36, 0.32]]} color="#f07878" lineWidth={2.6} />
              <mesh position={[0, 0.5, 0.32]}>
                <planeGeometry args={[0.3, 0.08]} />
                <meshBasicMaterial color="#101a23" />
              </mesh>
              <mesh position={[0, 0.78, 0.1]}>
                <coneGeometry args={[0.13, 0.26, 3]} />
                <meshStandardMaterial color="#e8c46a" emissive="#f2a65a" emissiveIntensity={0.5} />
              </mesh>
              <Crowd position={[0.72, 0, 0.52]} count={6} alarm />
              <group position={[-0.7, 0, 0.4]}>
                <mesh position={[0, 0.17, 0]}>
                  <cylinderGeometry args={[0.035, 0.045, 0.24, 6]} />
                  <meshStandardMaterial color="#8fd3b8" />
                </mesh>
                <mesh position={[0, 0.32, 0]}>
                  <sphereGeometry args={[0.045, 6, 6]} />
                  <meshStandardMaterial color="#d8b391" />
                </mesh>
              </group>
              <Barrier position={[0, 0, 0.6]} />
            </>
          )}

          {visual.kind === 'school-flu' && (
            <>
              <mesh position={[0, height * 0.5, 0.43]}>
                <planeGeometry args={[0.72, height]} />
                <meshBasicMaterial color="#18232a" transparent opacity={0.55} depthTest={false} />
              </mesh>
              <mesh position={[0, height * 0.82, 0.46]}>
                <planeGeometry args={[0.44, 0.12]} />
                <meshBasicMaterial color="#3a2a12" transparent opacity={0.9} depthTest={false} />
              </mesh>
              {[-0.24, 0, 0.24].map((offset) => (
                <group key={offset} position={[offset, height * 0.62, 0.46]}>
                  <mesh>
                    <planeGeometry args={[0.13, 0.17]} />
                    <meshBasicMaterial color="#141d26" depthTest={false} />
                  </mesh>
                  <Line points={[[-0.05, 0, 0.01], [0.05, 0, 0.01]]} color="#8fd3b8" lineWidth={1.5} />
                  <Line points={[[0, -0.05, 0.01], [0, 0.05, 0.01]]} color="#8fd3b8" lineWidth={1.5} />
                  <mesh position={[0, -0.12, 0.01]}>
                    <planeGeometry args={[0.12, 0.02]} />
                    <meshBasicMaterial color="#4a565e" depthTest={false} />
                  </mesh>
                </group>
              ))}
              <group position={[0.72, 0, 0.5]}>
                <mesh position={[0, 0.17, 0]}>
                  <cylinderGeometry args={[0.035, 0.045, 0.24, 6]} />
                  <meshStandardMaterial color="#8fd3b8" />
                </mesh>
                <mesh position={[0, 0.32, 0]}>
                  <sphereGeometry args={[0.045, 6, 6]} />
                  <meshStandardMaterial color="#d8b391" />
                </mesh>
              </group>
              <Crowd position={[-0.72, 0, 0.42]} count={3} />
              <mesh position={[0, 0.03, 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.32, 20]} />
                <meshStandardMaterial color="#8d98a1" transparent opacity={0.25} />
              </mesh>
            </>
          )}

          {visual.kind === 'intersection-crash' && (
            <>
              <HazardPerimeter radius={0.6} />
              {[
                { x: -0.22, z: -0.12, r: -0.5, color: '#7f8a93' },
                { x: 0.24, z: 0.16, r: 0.6, color: '#a8a196' },
              ].map((pose, index) => (
                <group key={index} position={[pose.x, 0, pose.z]} rotation={[0, pose.r, 0]}>
                  <mesh position={[0, 0.14, 0]}>
                    <boxGeometry args={[0.42, 0.22, 0.26]} />
                    <meshStandardMaterial color={pose.color} />
                  </mesh>
                  <mesh position={[0, 0.2, 0.14]}>
                    <boxGeometry args={[0.16, 0.12, 0.02]} />
                    <meshStandardMaterial color="#4a565e" />
                  </mesh>
                </group>
              ))}
              <Debris position={[0, 0, 0.2]} count={9} spread={0.45} color="#6b6259" />
              <Crowd position={[0.65, 0, 0.55]} count={5} alarm />
              <Cone position={[-0.5, 0, 0.5]} />
              <Cone position={[0.5, 0, 0.5]} />
            </>
          )}

          {visual.kind === 'plaza-distress' && (
            <>
              <Line
                points={[[-0.7, 0.06, 0.55], [-0.3, 0.06, 0.2], [0, 0.06, 0]]}
                color="#7bb7e8"
                lineWidth={1.8}
                dashed
                dashSize={0.1}
                gapSize={0.07}
              />
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
                <ringGeometry args={[0.1, 0.14, 18]} />
                <meshBasicMaterial color="#f2a65a" transparent opacity={0.9} side={THREE.DoubleSide} />
              </mesh>
              <Crowd position={[0.28, 0, 0.18]} count={5} />
              <Crowd position={[-0.6, 0, 0.42]} count={2} />
            </>
          )}

          {visual.kind === 'bridge-deck-crack' && (
            <>
              <Line points={[[-0.45, 0.2, -0.18], [-0.18, 0.2, 0.08], [0.05, 0.2, -0.12], [0.32, 0.2, 0.16], [0.46, 0.2, 0.04]]} color="#20282e" lineWidth={3} />
              <Line points={[[-0.45, 0.21, -0.16], [-0.18, 0.21, 0.1], [0.05, 0.21, -0.1], [0.32, 0.21, 0.18], [0.46, 0.21, 0.06]]} color="#c6d2d8" lineWidth={1} />
              <Barrier position={[-0.3, 0, 0.4]} />
              <Barrier position={[0.3, 0, 0.4]} />
              {[-0.18, 0.18].map((offset) => (
                <mesh key={offset} position={[offset, 0.5, -0.32]}>
                  <cylinderGeometry args={[0.05, 0.05, 0.12, 10]} />
                  <meshStandardMaterial color="#101a23" emissive="#7bb7e8" emissiveIntensity={0.7} />
                </mesh>
              ))}
            </>
          )}

          {visual.kind === 'road-collapse' && (
            <>
              <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.38, 24]} />
                <meshStandardMaterial color="#171f26" roughness={1} />
              </mesh>
              <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.36, 0.42, 24]} />
                <meshBasicMaterial color="#8a6a3c" transparent opacity={0.8} side={THREE.DoubleSide} />
              </mesh>
              {[-0.28, 0, 0.28].map((offset) => (
                <mesh key={offset} position={[offset, 0.06, -0.26]} rotation={[0, offset * 2, 0]}>
                  <boxGeometry args={[0.18, 0.05, 0.14]} />
                  <meshStandardMaterial color="#4a565e" />
                </mesh>
              ))}
              <Debris position={[0, 0, 0.22]} count={9} spread={0.4} color="#6b6259" />
              <Cone position={[-0.5, 0, 0.32]} />
              <Cone position={[0.5, 0, 0.32]} />
            </>
          )}

          {visual.kind === 'water-main-break' && (
            <>
              <mesh position={[0, 0.12, -0.1]}>
                <boxGeometry args={[0.3, 0.16, 0.22]} />
                <meshStandardMaterial color="#5c6870" metalness={0.3} />
              </mesh>
              <WaterSurface position={[0, 0.08, 0.15]} radius={0.55} opacity={0.65} />
              <WaterJet position={[0, 0.18, -0.05]} height={0.9} />
              <Sparks position={[0, 0.2, -0.05]} count={6} spread={0.2} />
              <Cone position={[-0.52, 0, 0.35]} />
              <Cone position={[0.52, 0, 0.35]} />
            </>
          )}

          {visual.kind === 'fallen-streetlight' && (
            <>
              <mesh position={[0, 0.1, 0]} rotation={[0, 0, Math.PI / 2 - 0.18]}>
                <cylinderGeometry args={[0.035, 0.045, 0.9, 8]} />
                <meshStandardMaterial color="#5c6870" metalness={0.3} />
              </mesh>
              <mesh position={[0.42, 0.16, 0]}>
                <boxGeometry args={[0.18, 0.12, 0.16]} />
                <meshStandardMaterial color="#e8d9a3" emissive="#f2a65a" emissiveIntensity={0.4} />
              </mesh>
              <Debris position={[-0.2, 0, 0.15]} count={5} spread={0.25} color="#4a565e" />
              <Barrier position={[0, 0, 0.42]} />
            </>
          )}

          {visual.kind === 'hydrant-burst' && (
            <>
              <mesh position={[0, 0.16, 0]}>
                <cylinderGeometry args={[0.09, 0.11, 0.32, 10]} />
                <meshStandardMaterial color="#c8473f" />
              </mesh>
              <mesh position={[0, 0.34, 0]}>
                <cylinderGeometry args={[0.13, 0.13, 0.05, 10]} />
                <meshStandardMaterial color="#e8d9a3" />
              </mesh>
              <WaterJet position={[0, 0.18, 0.12]} height={0.8} color="#8fd0ef" />
              <WaterJet position={[0.12, 0.18, 0.08]} height={0.6} color="#8fd0ef" />
              <WaterSurface position={[0, 0.08, 0.12]} radius={0.5} opacity={0.6} />
              <Cone position={[-0.48, 0, 0.3]} />
              <Cone position={[0.48, 0, 0.3]} />
            </>
          )}

          {visual.kind === 'sewer-backup' && (
            <>
              <Grate position={[0, 0, 0]} />
              <mesh position={[0, 0.085, 0.08]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.45, 24]} />
                <meshStandardMaterial color="#3c4a3f" transparent opacity={0.75} />
              </mesh>
              <Drips position={[0, 0.15, 0]} count={6} width={0.24} />
              <Debris position={[0, 0, 0.2]} count={7} spread={0.3} color="#4f5a43" />
              <Barrier position={[-0.42, 0, 0.35]} />
              <Barrier position={[0.42, 0, 0.35]} />
            </>
          )}

          {visual.kind === 'retaining-wall-failure' && (
            <>
              <mesh position={[-0.1, 0.3, -0.12]} rotation={[0, 0, -0.28]}>
                <boxGeometry args={[0.16, 0.62, 0.6]} />
                <meshStandardMaterial color="#8a7b66" roughness={1} />
              </mesh>
              <mesh position={[0.18, 0.04, 0.12]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.26, 18]} />
                <meshStandardMaterial color="#6b5c49" />
              </mesh>
              <Debris position={[0.2, 0, 0.24]} count={9} spread={0.36} color="#746453" />
              <Line points={[[0.4, 0.08, -0.3], [0.52, 0.08, 0.1], [0.4, 0.08, 0.4]]} color="#f07878" lineWidth={1.8} dashed dashSize={0.1} gapSize={0.07} />
              <Cone position={[-0.5, 0, 0.35]} />
              <Cone position={[0.5, 0, 0.35]} />
            </>
          )}

          {visual.kind === 'substation-failure' && (
            <>
              <mesh position={[0, height * 0.5, 0.43]}>
                <planeGeometry args={[0.75, height]} />
                <meshBasicMaterial color="#0a1018" transparent opacity={0.5} depthTest={false} />
              </mesh>
              <mesh position={[0, height * 0.3, 0]}>
                <boxGeometry args={[0.5, height * 0.6, 0.4]} />
                <meshStandardMaterial color="#3a4650" />
              </mesh>
              {[-0.16, 0.16].map((offset) => (
                <mesh key={offset} position={[offset, height * 0.35, 0.24]}>
                  <cylinderGeometry args={[0.08, 0.08, height * 0.45, 8]} />
                  <meshStandardMaterial color="#5c6870" emissive="#000000" />
                </mesh>
              ))}
              {[-0.22, 0.22].map((offset) => (
                <mesh key={offset} position={[offset, height * 0.66, 0.25]}>
                  <sphereGeometry args={[0.05, 8, 8]} />
                  <meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.2} />
                </mesh>
              ))}
              <Line points={[[-0.4, 0.5, 0.32], [-0.18, 0.58, 0.34], [0.08, 0.48, 0.32], [0.38, 0.56, 0.34]]} color="#7bb7e8" lineWidth={1.2} dashed dashSize={0.1} gapSize={0.08} />
            </>
          )}

          {visual.kind === 'downed-power-lines' && (
            <>
              <HazardPerimeter radius={0.6} />
              <Line points={[[-0.6, 0.12, -0.35], [-0.25, 0.08, -0.05], [0.1, 0.08, 0.1], [0.55, 0.12, 0.35]]} color="#2f3c44" lineWidth={2.6} />
              <Line points={[[-0.5, 0.1, 0.2], [-0.2, 0.06, 0.32], [0.18, 0.06, 0.18], [0.5, 0.1, 0.02]]} color="#4a565e" lineWidth={1.8} />
              <Sparks position={[0, 0.16, 0.1]} count={10} spread={0.45} />
              <Cone position={[-0.52, 0, 0.42]} />
              <Cone position={[0.52, 0, 0.42]} />
            </>
          )}

          {visual.kind === 'fire' && (
            <>
              <HazardPerimeter radius={0.48} />
              <Flames position={[0, 0.22, 0]} count={4} />
              <DenseSmoke position={[0.1, 0.9, 0]} enabled={props.smokeEnabled} heavy={false} />
              <FlickerLight position={[0, 0.65, 0]} />
            </>
          )}

          {visual.kind === 'flood' && (
            <>
              <WaterSurface position={[0, 0.075, 0]} radius={0.5} opacity={0.5} />
              <Ripples radius={0.34} />
            </>
          )}

          {visual.kind === 'structural' && (
            <>
              <Crack points={[[-0.45, 0.06, -0.12], [-0.2, 0.06, 0.05], [0.05, 0.06, -0.09], [0.3, 0.06, 0.11], [0.46, 0.06, 0.02]]} />
              <Crack points={[[0.05, 0.06, -0.09], [0.12, 0.06, -0.28], [0.32, 0.06, -0.34]]} />
              <Debris position={[0, 0, 0.16]} count={9} spread={0.4} />
            </>
          )}

          {visual.kind === 'power' && (
            <>
              <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.36, 18]} />
                <meshStandardMaterial depthTest={false} color="#101a23" transparent opacity={0.75} />
              </mesh>
              <Sparks position={[0, 0.15, 0]} count={10} spread={0.45} />
              <Line points={[[-0.4, 0.6, 0], [-0.14, 0.72, 0], [0.08, 0.5, 0], [0.4, 0.68, 0]]} color="#7bb7e8" lineWidth={1.8} />
            </>
          )}

          {visual.kind === 'medical' && <Crowd position={[0, 0, 0]} count={6} alarm />}
          {visual.kind === 'water' && <WaterSurface position={[0, 0.075, 0]} radius={0.44} opacity={0.6} />}
          {visual.kind === 'shelter' && <Crowd position={[0, 0, 0]} count={8} />}
          {visual.kind === 'comms' && (
            <Line points={[[-0.42, 0.6, 0], [-0.16, 0.76, 0], [0.06, 0.54, 0], [0.36, 0.72, 0]]} color="#7bb7e8" lineWidth={2} dashed dashSize={0.12} gapSize={0.08} />
          )}
          {visual.kind === 'supply' && (
            <>
              {[-0.22, 0, 0.22].map((offset) => (
                <mesh key={offset} position={[offset, 0.1, 0]}>
                  <boxGeometry args={[0.17, 0.2, 0.17]} />
                  <meshStandardMaterial depthTest={false} color="#b09d85" />
                </mesh>
              ))}
              <Debris position={[0, 0, 0.2]} count={5} spread={0.3} />
            </>
          )}
          {BESPOKE_INCIDENT_KINDS.has(visual.kind) && (
            <BespokeEffects3D
              kind={visual.kind}
              height={height}
              smokeEnabled={props.smokeEnabled}
            />
          )}
          {!BESPOKE_INCIDENT_KINDS.has(visual.kind) && INCIDENT_PRESETS[visual.kind] && (
            <PresetEffects3D
              recipe={INCIDENT_PRESETS[visual.kind]!}
              height={height}
              smokeEnabled={props.smokeEnabled}
              tile={visual.tile}
              intensity={visual.intensity}
              kind={visual.kind}
            />
          )}
          </group>
          <IncidentLabel
            id={incident.id}
            priority={SEVERITY_PRIORITY[incident.severity] ?? 0}
            title={truncate(incident.title, 30)}
            subtitle={truncate(status ?? `${where} — ${what}`, 52)}
            color={alert}
            position={[0, beaconHeight + 1.2, 0]}
          />
        </group>
      );
    })}
    {props.responseScenes && props.responseScenes.length > 0 && (
      <ResponseVisuals3D scenes={props.responseScenes} />
    )}
  </LabelRegistry.Provider>
  );
};
