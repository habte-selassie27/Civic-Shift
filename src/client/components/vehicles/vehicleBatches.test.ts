import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ambientScaleFor, vehicleBatch, AMBIENT_VEHICLE_SCALE } from './vehicleBatches';

const FAMILIES = ['car', 'ambulance', 'fire', 'utility'] as const;

describe('batched vehicle geometry', () => {
  it.each(FAMILIES)('%s merges into paint + trim buffers with baked colours', (family) => {
    const batch = vehicleBatch(family);
    for (const geometry of [batch.paint, batch.trim]) {
      expect(geometry.getAttribute('position')).toBeDefined();
      expect(geometry.getAttribute('normal')).toBeDefined();
      expect(geometry.getAttribute('uv')).toBeDefined();
      const colors = geometry.getAttribute('color');
      expect(colors).toBeDefined();
      expect(colors.count).toBe(geometry.getAttribute('position').count);
      expect(geometry.getIndex()).not.toBeNull();
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      expect(Number.isFinite(box.min.x)).toBe(true);
      expect(Number.isFinite(box.max.z)).toBe(true);
    }
    expect(batch.paint.getAttribute('position').count).toBeGreaterThan(200);
    expect(batch.trim.getAttribute('position').count).toBeGreaterThan(800);
  });

  it('paint colours are neutral shades so instanceColor can repaint the car', () => {
    const colors = vehicleBatch('car').paint.getAttribute('color');
    for (let i = 0; i < colors.count; i++) {
      const r = colors.getX(i);
      const g = colors.getY(i);
      const b = colors.getZ(i);
      expect(r).toBeCloseTo(g, 5);
      expect(g).toBeCloseTo(b, 5);
      expect(r).toBeGreaterThan(0.15);
      expect(r).toBeLessThan(2.1);
    }
  });

  it('keeps trim colours (glass, tyres, lamps) untinted', () => {
    const colors = vehicleBatch('car').trim.getAttribute('color');
    const distinct = new Set<string>();
    for (let i = 0; i < colors.count; i++) {
      distinct.add(
        `${colors.getX(i).toFixed(3)},${colors.getY(i).toFixed(3)},${colors.getZ(i).toFixed(3)}`,
      );
    }
    expect(distinct.size).toBeGreaterThan(4);
  });

  it('lays the model nose along +Z for the traffic orientation maths', () => {
    const boxFor = (geometry: THREE.BufferGeometry): THREE.Box3 => {
      const box = new THREE.Box3();
      box.setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
      return box;
    };
    for (const family of FAMILIES) {
      const batch = vehicleBatch(family);
      const box = boxFor(batch.paint).union(boxFor(batch.trim));
      const size = box.getSize(new THREE.Vector3());
      expect(size.z).toBeGreaterThan(size.x * 1.8);
    }
  });

  it('points the headlights down +Z', () => {
    const batch = vehicleBatch('car');
    const colors = batch.trim.getAttribute('color');
    const positions = batch.trim.getAttribute('position');
    const target = new THREE.Color('#FFF2B5');
    let found = 0;
    let minZ = Number.POSITIVE_INFINITY;
    for (let i = 0; i < colors.count; i++) {
      if (
        Math.abs(colors.getX(i) - target.r) < 0.02 &&
        Math.abs(colors.getY(i) - target.g) < 0.02 &&
        Math.abs(colors.getZ(i) - target.b) < 0.02
      ) {
        found += 1;
        minZ = Math.min(minZ, positions.getZ(i));
      }
    }
    expect(found).toBeGreaterThan(0);
    expect(minZ).toBeGreaterThan(0);
  });

  it('sizes ambient vehicles to a lane', () => {
    expect(ambientScaleFor('car')).toBe(AMBIENT_VEHICLE_SCALE);
    expect(ambientScaleFor('bus')).toBeGreaterThan(ambientScaleFor('car'));
    expect(AMBIENT_VEHICLE_SCALE * 1.48).toBeLessThan(0.3);
  });
});