import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { HOME_OFFSET, cityCenterPoint, cityCorners, projectedFitZoom } from './City3D';

/** Builds the same home-pose orthographic camera the 3D city uses. */
const framed = (width: number, height: number) => {
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 500);
  const target = cityCenterPoint();
  camera.position.copy(target).add(HOME_OFFSET);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  camera.zoom = projectedFitZoom(camera, { width, height });
  camera.updateProjectionMatrix();
  return { camera, target };
};

describe('3D city framing', () => {
  it('centers the camera on the city, not the world origin', () => {
    const target = cityCenterPoint();
    expect(target.x).toBeGreaterThan(0);
    expect(target.z).toBeGreaterThan(0);
    expect(target.x).not.toBeCloseTo(0, 1);
    expect(target.z).not.toBeCloseTo(0, 1);
    expect(cityCorners().length).toBeGreaterThan(400);
  });

  it('produces a finite, positive fit zoom', () => {
    const zoom = projectedFitZoom(framed(950, 600).camera, { width: 950, height: 600 });
    expect(Number.isFinite(zoom)).toBe(true);
    expect(zoom).toBeGreaterThan(1);
  });

  // The whole city (terrain edges + building roofs) must stay inside the
  // viewport for every realistic webview size — no cropping, no clipping.
  const viewports: Array<[number, number]> = [
    [320, 240],
    [480, 800],
    [950, 600],
    [1600, 900],
    [1080, 240],
  ];
  for (const [width, height] of viewports) {
    it(`keeps every city corner on screen at ${width}x${height}`, () => {
      const { camera } = framed(width, height);
      let worstX = 0;
      let worstY = 0;
      for (const point of cityCorners()) {
        const ndc = point.clone().project(camera);
        worstX = Math.max(worstX, Math.abs(ndc.x));
        worstY = Math.max(worstY, Math.abs(ndc.y));
      }
      expect(worstX).toBeLessThanOrEqual(1);
      expect(worstY).toBeLessThanOrEqual(1);
    });
  }

  it('zooming out never crops the city (fit zoom is the floor)', () => {
    const { camera } = framed(950, 600);
    const fitZoom = camera.zoom;
    // The controls clamp zoom-out at the fit zoom, so re-deriving it from the
    // home pose must return the same value.
    expect(projectedFitZoom(camera, { width: 950, height: 600 })).toBeCloseTo(fitZoom, 6);
  });
});
