/**
 * Shared 3D incident visuals. Consumes the same `visualForIncident` model as
 * the SVG map so both renderers show the same event, location and intensity.
 *
 * The effects are built from layered primitives rather than flat markers:
 * flames have cores, embers, heat glow and flickering light; water has depth,
 * foam, ripples and flow; structural damage has branching cracks, dust and
 * tilted supports; fire incidents gain hazard perimeters and responding engines.
 */

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { BUILDING_PROFILE, CITY, buildingAt } from '../../shared/city';
import { DISTRICT_LABELS } from '../../shared/constants';
import type { ViewIncident } from '../../shared/api';
import { INCIDENT_PRESETS, visualForIncident, type IncidentVisualKind, type IncidentRecipe } from '../../shared/world/incidentVisuals';

const SCALE = 1.15;
const world = (x: number, y: number): [number, number] => [
  (x - 3) * SCALE,
  (y - 3) * SCALE,
];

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

const IncidentLabel = ({ title, subtitle, color, position }: {
  readonly title: string;
  readonly subtitle: string;
  readonly color: string;
  readonly position: [number, number, number];
}) => {
  const texture = useMemo(
    () => incidentLabelTexture(title, subtitle, color),
    [title, subtitle, color],
  );
  return (
    <sprite position={position} scale={[3.6, 0.9, 1]} renderOrder={20}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
};

type Props = {
  readonly incidents: readonly ViewIncident[];
  readonly smokeEnabled: boolean;
  readonly floodedRoadKeys: readonly string[];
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

const EmergencyVehicles = ({ center }: { readonly center: [number, number] }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((child, index) => {
      const bar = (child as THREE.Group).getObjectByName('lightbar');
      if (bar) {
        const material = (bar as THREE.Mesh).material as THREE.MeshStandardMaterial;
        material.emissiveIntensity = Math.floor(clock.elapsedTime * 4 + index) % 2 === 0 ? 1.4 : 0.1;
      }
    });
  });
  return (
    <group ref={ref}>
      {[
        { x: -0.65, z: 0.7, r: -0.25 },
        { x: 0.7, z: 0.72, r: 0.3 },
      ].map((pose, index) => (
        <group key={index} position={[center[0] + pose.x, 0, center[1] + pose.z]} rotation={[0, pose.r, 0]}>
          <mesh position={[0, 0.18, 0]}>
            <boxGeometry args={[0.42, 0.22, 0.24]} />
            <meshStandardMaterial depthTest={false} color="#b23c38" roughness={0.65} />
          </mesh>
          <mesh position={[0.08, 0.3, 0]}>
            <boxGeometry args={[0.18, 0.14, 0.22]} />
            <meshStandardMaterial depthTest={false} color="#e8e2d2" />
          </mesh>
          {[-0.14, 0.14].map((offset) => (
            <mesh key={offset} position={[offset, 0.07, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.045, 0.045, 0.03, 8]} />
              <meshStandardMaterial depthTest={false} color="#20282e" />
            </mesh>
          ))}
          <mesh name="lightbar" position={[0, 0.4, 0]}>
            <boxGeometry args={[0.16, 0.04, 0.08]} />
            <meshStandardMaterial depthTest={false} color="#7bb7e8" emissive="#7bb7e8" emissiveIntensity={1.2} />
          </mesh>
        </group>
      ))}
      <Line
        points={[[center[0] - 0.55, 0.08, center[1] + 0.62], [center[0] - 0.15, 0.04, center[1] + 0.28], [center[0], 0.02, center[1]]]}
        color="#dfe8ea"
        lineWidth={1.6}
      />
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

/** Generic Three.js preset renderer for incidents 31–70. */
const PresetEffects3D = ({ recipe, height, smokeEnabled }: {
  readonly recipe: IncidentRecipe;
  readonly height: number;
  readonly smokeEnabled: boolean;
}) => (
  <group>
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
  </group>
);

export const IncidentVisuals3D = (props: Props) => (
  <>
    {props.incidents.map((incident) => {
      const visual = visualForIncident(incident);
      const [wx, wz] = world(visual.tile.x, visual.tile.y);
      const building = buildingAt(visual.tile.x, visual.tile.y);
      const height = building ? BUILDING_PROFILE[building.kind].height : 1;
      const alert = ALERT_COLORS[incident.severity] ?? '#f07878';
      const where = `${DISTRICT_LABELS[incident.district] ?? incident.district} · ${visual.tile.x},${visual.tile.y}`;
      const what = truncate(visual.spec?.summary ?? incident.summary, 46);
      const beaconHeight = Math.max(4.2, height + 2.2);

      return (
        <group key={`${visual.kind}-${incident.id}`} position={[wx, 0, wz]}>
          <AttentionBeacon color={alert} height={beaconHeight} />
          <group scale={scaleFor(visual.kind)}>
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
              <EmergencyVehicles center={[0, 0]} />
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
              <EmergencyVehicles center={[0, 0]} />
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
              <HazardPerimeter radius={0.58} />
              <mesh position={[0, height * 0.3, 0]}>
                <boxGeometry args={[0.5, height * 0.6, 0.45]} />
                <meshStandardMaterial color="#2f3c44" />
              </mesh>
              {[-0.18, 0.18].map((offset) => (
                <mesh key={offset} position={[offset, height * 0.35, 0.25]}>
                  <cylinderGeometry args={[0.09, 0.09, height * 0.5, 8]} />
                  <meshStandardMaterial color="#6b6259" emissive="#f2a65a" emissiveIntensity={0.5} />
                </mesh>
              ))}
              <Line points={[[-0.35, height * 0.72, 0.3], [-0.16, height * 0.6, 0.32], [-0.22, height * 0.58, 0.34], [0.12, height * 0.48, 0.32]]} color="#bfe8ff" lineWidth={2.2} />
              <Sparks position={[0, height * 0.5, 0.3]} count={12} spread={0.5} />
              <Flames position={[0, 0.2, 0.3]} scale={0.85} count={4} />
              <DenseSmoke position={[0.1, height + 0.1, 0]} enabled={props.smokeEnabled} heavy />
              <FlickerLight position={[0, 0.8, 0.2]} color="#bfe8ff" intensity={1.6} />
            </>
          )}

          {visual.kind === 'market-stall-fire' && (
            <>
              <HazardPerimeter radius={0.55} />
              {[-0.28, 0, 0.28].map((offset, index) => (
                <group key={offset}>
                  <mesh position={[offset, 0.24, 0.3]}>
                    <boxGeometry args={[0.28, 0.3, 0.24]} />
                    <meshStandardMaterial color={index % 2 ? '#d96f4a' : '#e8c46a'} />
                  </mesh>
                  <mesh position={[offset, 0.45, 0.3]} rotation={[0, 0, 0.15]}>
                    <boxGeometry args={[0.3, 0.04, 0.26]} />
                    <meshStandardMaterial color="#e8c46a" />
                  </mesh>
                  <Flames position={[offset, 0.32, 0.4]} scale={0.45} count={2} />
                </group>
              ))}
              <Debris position={[0, 0, 0.45]} count={8} spread={0.4} color="#8a6a3c" />
              <DenseSmoke position={[0, 0.8, 0]} enabled={props.smokeEnabled} heavy={false} />
              <Crowd position={[0.7, 0, 0.6]} count={5} alarm />
              <FlickerLight position={[0, 0.5, 0.3]} />
            </>
          )}

          {visual.kind === 'parkland-wildfire' && (
            <>
              <HazardPerimeter radius={0.72} />
              {([[-0.32, 0.1], [0, -0.18], [0.32, 0.12]] as const).map(([x, z], index) => (
                <group key={index} position={[x, 0, z]}>
                  <mesh position={[0, 0.28, 0]}>
                    <coneGeometry args={[0.18, 0.56, 6]} />
                    <meshStandardMaterial color="#3f5f45" />
                  </mesh>
                  <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <circleGeometry args={[0.2, 12]} />
                    <meshStandardMaterial color="#4a4035" transparent opacity={0.7} />
                  </mesh>
                  <Flames position={[0, 0.12, 0]} scale={0.5} count={2} />
                </group>
              ))}
              <DenseSmoke position={[0, 0.9, 0]} enabled={props.smokeEnabled} heavy />
              <Sparks position={[0, 0.5, 0]} count={10} spread={0.6} />
              <FlickerLight position={[0, 0.6, 0]} />
            </>
          )}

          {visual.kind === 'hospital-wing-fire' && (
            <>
              <HazardPerimeter radius={0.62} />
              <SootAndWindows height={height} />
              <Flames position={[0, height * 0.62, 0.45]} scale={0.7} count={4} />
              <DenseSmoke position={[0, height + 0.05, 0.2]} enabled={props.smokeEnabled} heavy />
              <Crowd position={[0.7, 0, 0.6]} count={6} alarm />
              <EmergencyVehicles center={[0, 0]} />
              <FlickerLight position={[0, height * 0.7, 0.2]} />
            </>
          )}

          {visual.kind === 'ambulance-backlog' && (
            <>
              <mesh position={[0, height * 0.3, 0.42]}>
                <boxGeometry args={[0.5, 0.35, 0.06]} />
                <meshStandardMaterial color="#2f3c44" />
              </mesh>
              {[0, 1, 2].map((index) => (
                <group key={index} position={[(index - 1) * 0.34, 0, 0.72 + (index % 2) * 0.12]} rotation={[0, (index - 1) * 0.15, 0]}>
                  <mesh position={[0, 0.13, 0]}>
                    <boxGeometry args={[0.34, 0.2, 0.22]} />
                    <meshStandardMaterial color="#eaf2f4" />
                  </mesh>
                  <mesh position={[0, 0.2, 0.12]}>
                    <boxGeometry args={[0.05, 0.12, 0.02]} />
                    <meshStandardMaterial color="#ff5d5d" />
                  </mesh>
                  <mesh position={[0, 0.27, 0]}>
                    <boxGeometry args={[0.08, 0.03, 0.08]} />
                    <meshStandardMaterial color={index % 2 === 0 ? '#7bb7e8' : '#f07878'} emissive={index % 2 === 0 ? '#7bb7e8' : '#f07878'} emissiveIntensity={1.2} />
                  </mesh>
                </group>
              ))}
              <Crowd position={[0.2, 0, 0.35]} count={5} alarm />
            </>
          )}

          {visual.kind === 'clinic-blackout' && (
            <>
              <mesh position={[0, height * 0.5, 0.43]}>
                <planeGeometry args={[0.75, height]} />
                <meshBasicMaterial color="#0a1018" transparent opacity={0.8} depthTest={false} />
              </mesh>
              <SootAndWindows height={height} glow={false} />
              {[-0.2, 0.2].map((offset) => (
                <mesh key={offset} position={[offset, height * 0.45, 0.45]}>
                  <boxGeometry args={[0.09, 0.07, 0.03]} />
                  <meshStandardMaterial color="#ff5d5d" emissive="#ff4444" emissiveIntensity={1.1} />
                </mesh>
              ))}
              <mesh position={[0.38, 0.2, 0.2]}>
                <boxGeometry args={[0.18, 0.35, 0.18]} />
                <meshStandardMaterial color="#7bb7e8" emissive="#3f97c2" emissiveIntensity={0.5} />
              </mesh>
              <FlickerLight position={[0, height * 0.4, 0.3]} color="#ff5d5d" intensity={0.8} />
            </>
          )}

          {visual.kind === 'heatstroke-cluster' && (
            <>
              <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.45, 24]} />
                <meshStandardMaterial color="#f2c46a" transparent opacity={0.18} />
              </mesh>
              <mesh position={[0, 0.42, -0.18]} rotation={[0, 0, Math.PI / 2]}>
                <coneGeometry args={[0.42, 0.7, 3]} />
                <meshStandardMaterial color="#8fbf83" transparent opacity={0.65} side={THREE.DoubleSide} />
              </mesh>
              <Crowd position={[0, 0, 0.1]} count={5} alarm />
              {[-0.22, 0, 0.22].map((offset) => (
                <group key={offset} position={[offset, 0, 0.1]}>
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
                    <ringGeometry args={[0.08, 0.12, 16]} />
                    <meshBasicMaterial color="#f2a65a" transparent opacity={0.9} side={THREE.DoubleSide} />
                  </mesh>
                  <Line points={[[offset - 0.04, 0.1, 0.02], [offset + 0.04, 0.1, 0.02]]} color="#eaf2f4" lineWidth={1.6} />
                  <Line points={[[offset, 0.06, 0.02], [offset, 0.14, 0.02]]} color="#eaf2f4" lineWidth={1.6} />
                </group>
              ))}
              <Crowd position={[0.7, 0, 0.45]} count={2} />
            </>
          )}

          {visual.kind === 'market-contamination' && (
            <>
              <mesh position={[0, 0.08, 0.15]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.42, 24]} />
                <meshStandardMaterial color="#6f8a6a" transparent opacity={0.6} />
              </mesh>
              <mesh position={[0, 0.2, 0.1]}>
                <boxGeometry args={[0.5, 0.32, 0.35]} />
                <meshStandardMaterial color="#9fb6bd" />
              </mesh>
              <Line points={[[-0.18, 0.12, 0.3], [0.18, 0.36, 0.3]]} color="#f07878" lineWidth={2.4} />
              <Line points={[[0.18, 0.12, 0.3], [-0.18, 0.36, 0.3]]} color="#f07878" lineWidth={2.4} />
              <mesh position={[0, 0.7, 0.1]}>
                <coneGeometry args={[0.12, 0.24, 3]} />
                <meshStandardMaterial color="#e8c46a" emissive="#f2a65a" emissiveIntensity={0.4} />
              </mesh>
              <Crowd position={[0.65, 0, 0.5]} count={5} alarm />
            </>
          )}

          {visual.kind === 'school-flu' && (
            <>
              <mesh position={[0, height * 0.5, 0.43]}>
                <planeGeometry args={[0.7, height]} />
                <meshBasicMaterial color="#20282e" transparent opacity={0.45} depthTest={false} />
              </mesh>
              {[-0.22, 0, 0.22].map((offset) => (
                <group key={offset} position={[offset, height * 0.62, 0.45]}>
                  <mesh>
                    <planeGeometry args={[0.12, 0.16]} />
                    <meshBasicMaterial color="#20282e" />
                  </mesh>
                  <Line points={[[-0.05, 0, 0.01], [0.05, 0, 0.01]]} color="#8fd3b8" lineWidth={1.4} />
                  <Line points={[[0, -0.05, 0.01], [0, 0.05, 0.01]]} color="#8fd3b8" lineWidth={1.4} />
                </group>
              ))}
              <Crowd position={[0.7, 0, 0.5]} count={4} />
              <Crowd position={[-0.7, 0, 0.4]} count={2} />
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
          {INCIDENT_PRESETS[visual.kind] && (
            <PresetEffects3D
              recipe={INCIDENT_PRESETS[visual.kind]!}
              height={height}
              smokeEnabled={props.smokeEnabled}
            />
          )}
          </group>
          <IncidentLabel
            title={truncate(incident.title, 30)}
            subtitle={truncate(`${where} — ${what}`, 52)}
            color={alert}
            position={[0, beaconHeight + 1.2, 0]}
          />
        </group>
      );
    })}
  </>
);
