import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createAmbulance,
  createCivilianCar,
  createFireTruck,
  createUtilityVan,
} from './vehicleMeshes';

describe('production vehicle meshes', () => {
  it.each([
    ['civilian car', createCivilianCar],
    ['ambulance', createAmbulance],
    ['fire truck', createFireTruck],
    ['utility van', createUtilityVan],
  ])('%s has a real multi-part model', (_label, factory) => {
    const group = factory();
    expect(group.children.length).toBeGreaterThan(15);
    expect(group.children.some((child) => child.userData.wheel === true)).toBe(true);
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) expect(object.geometry).toBeDefined();
    });
  });

  it('gives emergency vehicles flashing beacon parts', () => {
    for (const factory of [createAmbulance, createFireTruck]) {
      const group = factory();
      const beacons: THREE.Object3D[] = [];
      group.traverse((object) => {
        if (object.userData.beacon === true) beacons.push(object);
      });
      expect(beacons.length).toBeGreaterThan(0);
    }
  });
});
