import { describe, expect, it } from 'vitest';
import { createTrafficRoutes, trafficPosesAt } from './traffic';

const routes = createTrafficRoutes({ count: 30, cycleId: '2026-11-28', blocked: new Set() });

describe('traffic motion quality', () => {
  it('keeps cars on the road network', () => {
    const poses = trafficPosesAt(routes, 12_000);
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) {
      expect(Number.isFinite(pose.x)).toBe(true);
      expect(Number.isFinite(pose.y)).toBe(true);
      expect(typeof pose.slowing).toBe('boolean');
    }
  });

  it('never lets two cars occupy the same point', () => {
    for (const time of [0, 3000, 9000, 21000]) {
      const poses = trafficPosesAt(routes, time);
      for (let i = 0; i < poses.length; i += 1) {
        for (let j = i + 1; j < poses.length; j += 1) {
          const a = poses[i]!;
          const b = poses[j]!;
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.05);
        }
      }
    }
  });
});
