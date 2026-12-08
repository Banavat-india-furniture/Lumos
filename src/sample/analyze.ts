import { shadeRadius, type Mesh, type ShadeParams } from "../shapes/shade";

export type Axis = "x" | "y" | "z";
export type Fit = { params: ShadeParams; rms: number; maxErr: number; mesh: Mesh };

const NT = 360; // angular bins (1°)
const NZ = 120; // slice heights. shortcut: twist is read from rib phase between slices, so ribs × twist past ~120 × 180° aliases; raise NZ if samples need it

/** Turn the sample so `up` points along +Z (flip = upside down), centre it on the Z axis, bottom at z = 0. */
export function orient(m: Mesh, up: Axis, flip: boolean): Mesh {
  const v = new Array<number>(m.vertices.length);
  for (let i = 0; i < v.length; i += 3) {
    let [x, y, z] = [m.vertices[i], m.vertices[i + 1], m.vertices[i + 2]];
    if (up === "x") [x, y, z] = [y, z, x];
    else if (up === "y") [x, y, z] = [z, x, y];
    if (flip) [y, z] = [-y, -z]; // 180° about X: a rotation, so handedness (twist direction) is kept
    v[i] = x; v[i + 1] = y; v[i + 2] = z;
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], v[i]); hi[a] = Math.max(hi[a], v[i]); }
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
  return { vertices: v.map((x, i) => x - c[i % 3]), triangles: m.triangles };
}

/** Outer and inner radius per (slice, angle bin); NaN where the slice has no surface in that bin. */
function slice(m: Mesh, zs: number[]) {
  const outer = zs.map(() => new Float64Array(NT).fill(NaN));
  const inner = zs.map(() => new Float64Array(NT).fill(NaN));
  const v = m.vertices, t = m.triangles, dz = zs[1] - zs[0];
  const put = (k: number, b: number, r: number) => {
    if (!(r <= outer[k][b])) outer[k][b] = r;
    if (!(r >= inner[k][b])) inner[k][b] = r;
  };
  const W = (2 * Math.PI) / NT;
  for (let f = 0; f < t.length; f += 3) {
    const p = [t[f], t[f + 1], t[f + 2]].map((i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]]);
    const zlo = Math.min(p[0][2], p[1][2], p[2][2]), zhi = Math.max(p[0][2], p[1][2], p[2][2]);
    for (let k = Math.max(0, Math.ceil((zlo - zs[0]) / dz)); k < zs.length && zs[k] <= zhi; k++) {
      const z = zs[k], cut: number[][] = [];
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [pa, pb] = [p[a], p[b]];
        if ((pa[2] - z) * (pb[2] - z) > 0 || pa[2] === pb[2]) continue;
        const s = (z - pa[2]) / (pb[2] - pa[2]);
        cut.push([pa[0] + s * (pb[0] - pa[0]), pa[1] + s * (pb[1] - pa[1])]);
      }
      if (cut.length < 2) continue;
      // Exact radius where the slice outline crosses each bin's centre ray (a max-in-bin estimate biases ribs outward).
      const [a, b] = cut, A = Math.atan2(a[1], a[0]);
      const D = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
      const [lo, hi] = D < 0 ? [A + D, A] : [A, A + D];
      for (let i = Math.ceil(lo / W); i <= Math.floor(hi / W); i++) {
        const dx = Math.cos(i * W), dy = Math.sin(i * W);
        const den = (b[0] - a[0]) * dy - (b[1] - a[1]) * dx;
        const u = den ? -(a[0] * dy - a[1] * dx) / den : 0;
        const x = a[0] + u * (b[0] - a[0]), y = a[1] + u * (b[1] - a[1]);
        if (u >= -1e-9 && u <= 1 + 1e-9 && x * dx + y * dy > 0) put(k, ((i % NT) + NT) % NT, Math.hypot(x, y));
      }
    }
  }
  return { outer, inner };
}

/** Fill empty bins from the nearest filled neighbours (circular). */
function fillGaps(row: Float64Array) {
  const filled = [...row.keys()].filter((i) => !Number.isNaN(row[i]));
  if (!filled.length) return false;
  for (let i = 0; i < NT; i++) {
    if (!Number.isNaN(row[i])) continue;
    let best = filled[0];
    for (const j of filled) if (Math.min(Math.abs(i - j), NT - Math.abs(i - j)) < Math.min(Math.abs(i - best), NT - Math.abs(i - best))) best = j;
    row[i] = row[best];
  }
  return true;
}

/** Least squares a + b·u + c·sin(πu). */
function fitProfile(us: number[], ms: number[]) {
  const f = (u: number) => [1, u, Math.sin(Math.PI * u)];
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], y = [0, 0, 0];
  us.forEach((u, k) => { const r = f(u); for (let i = 0; i < 3; i++) { y[i] += r[i] * ms[k]; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } });
  // 3×3 solve by Cramer's rule
  const det = (M: number[][]) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D = det(A);
  return [0, 1, 2].map((c) => det(A.map((row, i) => row.map((x, j) => (j === c ? y[i] : x)))) / D);
}

/** Measure a shade sample and fit Lumos's shade parameters (r(θ, z) model in shapes/shade.ts). */
export function analyze(sample: Mesh, up: Axis = "z", flip = false): Fit {
  const mesh = orient(sample, up, flip);
  let H = 0;
  for (let i = 2; i < mesh.vertices.length; i += 3) H = Math.max(H, mesh.vertices[i]);
  if (!(H > 5)) throw new Error("Sample is flatter than 5 mm along the chosen up axis: pick another up axis");
  const zs = Array.from({ length: NZ }, (_, k) => H * (0.01 + (0.98 * k) / (NZ - 1)));
  const { outer, inner } = slice(mesh, zs);
  const rows = zs.map((_, k) => k).filter((k) => fillGaps(outer[k]));
  if (rows.length < NZ / 2) throw new Error("Could not find a closed outline in most heights: is this a lamp shade?");
  const us = rows.map((k) => zs[k] / H);

  const means = rows.map((k) => outer[k].reduce((a, b) => a + b, 0) / NT);
  const [a, b, c] = fitProfile(us, means);

  // Ribs: strongest angular harmonic of the residual; twist from how its phase drifts with height.
  const th = Array.from({ length: NT }, (_, i) => (2 * Math.PI * i) / NT);
  const harm = (row: Float64Array, m: number, h: number) => {
    let C = 0, S = 0;
    for (let i = 0; i < NT; i++) { C += (row[i] - m) * Math.cos(h * th[i]); S += (row[i] - m) * Math.sin(h * th[i]); }
    return { amp: (2 / NT) * Math.hypot(C, S), phase: Math.atan2(-S, C) };
  };
  let ribs = 0, best = 0;
  for (let h = 2; h <= 60; h++) {
    const amp = rows.reduce((s, k, j) => s + harm(outer[k], means[j], h).amp, 0) / rows.length;
    if (amp > best) [best, ribs] = [amp, h];
  }
  let twist = 0, ribDepth = 0;
  if (best < 0.15) ribs = 0;
  else {
    const hs = rows.map((k, j) => harm(outer[k], means[j], ribs));
    ribDepth = hs.reduce((s, x) => s + x.amp, 0) / hs.length;
    const ph = hs.map((x) => x.phase);
    for (let j = 1; j < ph.length; j++) ph[j] = ph[j - 1] + Math.atan2(Math.sin(ph[j] - ph[j - 1]), Math.cos(ph[j] - ph[j - 1]));
    const mu = us.reduce((s, u) => s + u, 0) / us.length, mp = ph.reduce((s, p) => s + p, 0) / ph.length;
    const slope = us.reduce((s, u, j) => s + (u - mu) * (ph[j] - mp), 0) / us.reduce((s, u) => s + (u - mu) ** 2, 0);
    twist = ((slope / ribs) * 180) / Math.PI;
  }

  // Inner wall: a second surface well inside the outer one means a walled print, else vase mode.
  const gaps: number[] = [];
  for (const k of rows)
    for (let i = 0; i < NT; i++) {
      const o = outer[k], slopeSpan = Math.abs(o[(i + 1) % NT] - o[(i + NT - 1) % NT]) / 2; // one bin of a steep rib flank is not a wall
      if (inner[k][i] < o[i] - 0.5 - slopeSpan) gaps.push(o[i] - inner[k][i]);
    }
  gaps.sort((x, y) => x - y);
  const walled = gaps.length > 0.5 * rows.length * NT;
  const params: ShadeParams = {
    height: H, bottomD: 2 * a, topD: 2 * (a + b), bulge: c, ribs, ribDepth, twist,
    style: walled ? 1 : 0, wall: walled ? gaps[gaps.length >> 1] : 1.6,
  };

  const R = shadeRadius(params);
  let se = 0, maxErr = 0;
  rows.forEach((k) => outer[k].forEach((r, i) => { const e = Math.abs(r - R(th[i], zs[k])); se += e * e; maxErr = Math.max(maxErr, e); }));
  return { params, rms: Math.sqrt(se / (rows.length * NT)), maxErr, mesh };
}

/** Fitted shade → the lamp params every shaded lamp type shares (lamps/common.ts shadeParams). */
export const toLampParams = (p: ShadeParams): Record<string, number> => ({
  shadeH: p.height, shadeEndD: p.bottomD, shadeOpenD: p.topD, bulge: p.bulge, ribs: p.ribs,
  ribDepth: p.ribDepth, twist: p.twist, shadeStyle: p.style, ...(p.style === 1 ? { shadeWall: p.wall } : {}),
});
