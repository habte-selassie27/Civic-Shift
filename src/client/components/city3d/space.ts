/** World-space layout of the 3D city: one tile is SCALE units; grid +x -> world +x, grid +y -> world +z. */
export const SCALE = 1.15;

export const world = (x: number, y: number): [number, number] => [
  (x - 3) * SCALE,
  (y - 3) * SCALE,
];

/** Inverse of `world`, rounded to the nearest tile. */
export const tileAtWorld = (wx: number, wz: number): { readonly x: number; readonly y: number } => ({
  x: Math.round(wx / SCALE + 3),
  y: Math.round(wz / SCALE + 3),
});
