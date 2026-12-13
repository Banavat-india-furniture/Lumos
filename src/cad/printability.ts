import type { Params, LampType } from "../lamps/types";

/** FDM limits the checks warn at (never block: the user may print with supports). */
export const MAX_OVERHANG = 45; // degrees from vertical
export const MIN_WALL = 0.6; // mm
const BED_SKIP = 0.4; // mm: faces this close to the part's lowest point lie on the bed
export const MIN_OVERHANG_AREA = 10; // mm²: less is mesh noise where two printable slopes cross, not something to support
export const MAX_BRIDGE = 10; // mm: a flat ceiling this narrow is bridged by the printer, wall to wall

/**
 * Faces that point down more than MAX_OVERHANG from vertical, in print orientation (z up, part on the bed).
 * Flat ceilings no wider than MAX_BRIDGE (nut pockets, slots, a notch top) are bridges, not overhangs.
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
  return dropBridges(v, t, faces, area);
}

/** Group flat ceiling faces by height; a group whose width (≈ 4·area / perimeter: 2× a strip's width, a disc's Ø) fits MAX_BRIDGE is a bridge. */
function dropBridges(v: ArrayLike<number>, t: ArrayLike<number>, faces: number[], area: number) {
  const flat = Math.cos((2 * Math.PI) / 180), key = (i: number) => `${v[3 * i].toFixed(3)},${v[3 * i + 1].toFixed(3)}`;
  const groups = new Map<string, { faces: number[]; area: number; edges: Map<string, number> }>();
  for (const f of faces) {
    const [a, b, c] = [t[3 * f], t[3 * f + 1], t[3 * f + 2]];
    const ux = v[3 * b] - v[3 * a], uy = v[3 * b + 1] - v[3 * a + 1], uz = v[3 * b + 2] - v[3 * a + 2];
    const wx = v[3 * c] - v[3 * a], wy = v[3 * c + 1] - v[3 * a + 1], wz = v[3 * c + 2] - v[3 * a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, len = Math.hypot(nx, ny, nz);
    if (-nz / len < flat) continue;
    const z = v[3 * a + 2].toFixed(2);
    let g = groups.get(z);
    if (!g) groups.set(z, (g = { faces: [], area: 0, edges: new Map() }));
    g.faces.push(f); g.area += len / 2;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const e = [key(p), key(q)].sort().join("|"); g.edges.set(e, (g.edges.get(e) ?? 0) + 1); }
  }
  const drop = new Set<number>();
  for (const g of groups.values()) {
    let per = 0;
    for (const [e, n] of g.edges) if (n === 1) { const [p, q] = e.split("|").map((s) => s.split(",").map(Number)); per += Math.hypot(p[0] - q[0], p[1] - q[1]); }
    if (per > 0 && (4 * g.area) / per <= MAX_BRIDGE) { for (const f of g.faces) drop.add(f); area -= g.area; }
  }
  return drop.size ? { area: Math.max(0, area), faces: faces.filter((f) => !drop.has(f)) } : { area, faces };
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
