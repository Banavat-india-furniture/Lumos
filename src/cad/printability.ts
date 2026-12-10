import type { Params, LampType } from "../lamps/types";

/** FDM limits the checks warn at (never block: the user may print with supports). */
export const MAX_OVERHANG = 45; // degrees from vertical
export const MIN_WALL = 0.6; // mm
const BED_SKIP = 0.4; // mm: faces this close to the part's lowest point lie on the bed

/**
 * Faces that point down more than MAX_OVERHANG from vertical, in print orientation (z up, part on the bed).
 * Returns their area (mm²) and triangle indices (into `triangles`, one per face).
 */
export function overhangs(v: ArrayLike<number>, t: ArrayLike<number>) {
  let zmin = Infinity;
  for (let i = 2; i < v.length; i += 3) zmin = Math.min(zmin, v[i]);
  const lim = -Math.sin((MAX_OVERHANG * Math.PI) / 180) - 1e-9, faces: number[] = [];
  let area = 0;
  for (let f = 0; f < t.length; f += 3) {
    const a = 3 * t[f], b = 3 * t[f + 1], c = 3 * t[f + 2];
    if (Math.max(v[a + 2], v[b + 2], v[c + 2]) < zmin + BED_SKIP) continue;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, len = Math.hypot(nx, ny, nz);
    if (len > 0 && nz / len < lim) { faces.push(f / 3); area += len / 2; }
  }
  return { area, faces };
}

/** Wall params (keys ending in "wall" / "Wall") thinner than MIN_WALL. */
export const thinWalls = (t: LampType, p: Params) =>
  t.params.filter((q) => /wall$/i.test(q.key) && (q.show?.(p) ?? true) && p[q.key] < MIN_WALL).map((q) => `${q.group ? `${q.group} ` : ""}${q.label.toLowerCase()} ${p[q.key]} mm`);

/** Size of a part on the bed (print orientation), and whether it fits the printer's build volume. */
export function bedFit(v: ArrayLike<number>, bed: [number, number, number]) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) { lo[i % 3] = Math.min(lo[i % 3], v[i]); hi[i % 3] = Math.max(hi[i % 3], v[i]); }
  const s = [0, 1, 2].map((k) => hi[k] - lo[k]);
  const [a, b] = [s[0], s[1]].sort((x, y) => y - x), [ba, bb] = [bed[0], bed[1]].sort((x, y) => y - x);
  return { size: s, fits: a <= ba + 0.01 && b <= bb + 0.01 && s[2] <= bed[2] + 0.01 };
}
