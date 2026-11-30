import { useEffect, useState } from 'react';
import { qualityFor, type DeviceProfile, type QualityTier } from '../shared/performance';

const detectDevice = (): DeviceProfile => {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    hardwareConcurrency: nav.hardwareConcurrency ?? 4,
    deviceMemory: nav.deviceMemory ?? 4,
    width: typeof window === 'undefined' ? 1200 : window.innerWidth,
    mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent ?? ''),
  };
};

export const useQuality = (): QualityTier => {
  const [tier, setTier] = useState<QualityTier>(() => qualityFor(detectDevice()));
  useEffect(() => {
    const update = () => setTier(qualityFor(detectDevice()));
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return tier;
};
