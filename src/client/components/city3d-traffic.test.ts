import { describe, expect, it } from 'vitest';
import { rotationFromScreenAngle } from './City3D';
import { segmentOrientation } from '../../shared/world/vehicles';

describe('ambient traffic orientation', () => {
  const directions: Array<[number, number]> = [
    [1, 0], [0, 1], [-1, 0], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
    [2, 1], [-2, 3],
  ];

  it.each(directions)('aims a Z-aligned car along grid (%i, %i)', (dx, dy) => {
    const screen = segmentOrientation({ x: 0, y: 0 }, { x: dx, y: dy });
    const theta = rotationFromScreenAngle(screen);
    const length = Math.hypot(dx, dy);
    const alignment = Math.sin(theta) * (dx / length) + Math.cos(theta) * (dy / length);
    expect(alignment).toBeCloseTo(1, 10);
  });
});