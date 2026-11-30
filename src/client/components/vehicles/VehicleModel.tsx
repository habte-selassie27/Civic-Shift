import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VehicleVariant } from './vehicleCatalog';
import { createVehicleMesh, familyForVariant } from './vehicleMeshes';

type Props = {
  readonly variant: VehicleVariant;
  readonly night?: boolean;
  readonly emergency?: boolean;
  readonly stopped?: boolean;
  readonly scale?: number;
  readonly wheelSpeed?: number;
};

/** World-units per model-unit. Keeps a 3.5-unit car about 0.85 tiles long. */
const MODEL_SCALE = 0.42;

/**
 * Bridges the four production vehicle models into the React Three Fiber city.
 * Movement, position and rotation remain authoritative from the simulation.
 */
export const VehicleModel = ({
  variant,
  emergency = false,
  stopped = false,
  scale = 1,
  wheelSpeed = 0,
}: Props) => {
  const family = familyForVariant(variant);
  const model = useMemo(() => createVehicleMesh(family), [family]);

  useEffect(() => {
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
  }, [model]);

  useFrame(({ clock }, delta) => {
    if (wheelSpeed > 0) {
      model.traverse((object) => {
        if (object.userData.wheel === true) object.rotation.y += delta * wheelSpeed;
      });
    }
    model.traverse((object) => {
      if (object.userData.beacon === true) {
        object.visible = emergency ? Math.floor(clock.elapsedTime * 6) % 2 === 0 : true;
      }
    });
    if (stopped) {
      // Brake cue is already carried by the fixed red tail lamp material.
      void 0;
    }
  });

  return <primitive object={model} scale={MODEL_SCALE * scale} />;
};
