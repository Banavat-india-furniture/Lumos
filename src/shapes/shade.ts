// Decorative shade surface as a pure function: r(θ, z). Meshed directly in JS (instant), lofted to B-rep only for STEP export.
export type ShadeParams = {
  height: number;
  bottomD: number;
  topD: number;
  bulge: number; // mm added to the radius at mid-height (negative = waist)
  ribs: number; // rib count, 0 = smooth
  ribDepth: number; // mm, peak-to-centre
  twist: number; // degrees the ribs turn from bottom to top
  style: number; // 0 = vase mode (closed solid for spiral printing), 1 = walled
  wall: number; // mm, walled style only
  // Perforation (optional; a pattern always prints walled: vase mode cannot have holes)
  pattern?: number; // 0 none, 1 round, 2 hex, 3 diamond, 4 oval slot
  cols?: number; // tiles around
  rows?: number; // tiles up
  holeBottom?: number; // hole size as a fraction of the tile, at the lowest row
  holeTop?: number; // … at the highest row
  stagger?: number; // 1 = odd rows shifted half a tile
  band?: number; // mm of solid wall kept at each end
};

export const patternOptions = ["None", "Round", "Hex", "Diamond", "Oval slot"];
export const perforated = (p: ShadeParams) => (p.pattern ?? 0) > 0;

export type Mesh = { vertices: number[]; triangles: number[] };

export const shadeOptions = ["Vase mode (spiral print)", "Walled"];

export function shadeRadius(p: ShadeParams) {
  const rb = p.bottomD / 2, rt = p.topD / 2, tw = (p.twist * Math.PI) / 180;
  return (th: number, z: number) => {
    const u = z / p.height;
    const base = rb + (rt - rb) * u + p.bulge * Math.sin(Math.PI * u);
    return base + (p.ribs > 0 ? p.ribDepth * Math.cos(p.ribs * (th + tw * u)) : 0);
  };
}

/** Smallest radius at the bottom edge (spider ring must fit inside it). */
export const shadeBottomMinR = (p: ShadeParams) => p.bottomD / 2 - (p.ribs > 0 ? p.ribDepth : 0);

/** Throws a readable error for shapes that would fold through themselves. */
export function checkShade(p: ShadeParams) {
  const minBase = Math.min(p.bottomD, p.topD) / 2 + Math.min(0, p.bulge);
  const inner = p.style === 1 || perforated(p) ? p.wall : 0;
  if (perforated(p) && p.height - 2 * (p.band ?? 0) < 10) throw new Error(`Shade is too short for its solid rims: height at least ${Math.ceil(2 * (p.band ?? 0) + 10)} mm`);
  if (minBase - (p.ribs > 0 ? p.ribDepth : 0) - inner < 3) throw new Error("Shade ribs/waist are too deep for its diameter: reduce rib depth or bulge");
}

const resolution = (p: ShadeParams) => ({ nt: Math.min(720, Math.max(96, p.ribs * 12)), nz: Math.max(24, Math.min(240, Math.round(p.height / 1.5))) });

export function shadeMesh(p: ShadeParams): Mesh {
  checkShade(p);
  if (perforated(p)) return perforatedMesh(p);
  const R = shadeRadius(p);
  const { nt, nz } = resolution(p);
  const vertices: number[] = [];
  const triangles: number[] = [];
  const ring = (dr: number) => {
    const start = vertices.length / 3;
    for (let k = 0; k <= nz; k++) {
      const z = (p.height * k) / nz;
      for (let i = 0; i < nt; i++) {
        const th = (2 * Math.PI * i) / nt;
        const r = R(th, z) - dr;
        vertices.push(r * Math.cos(th), r * Math.sin(th), z);
      }
    }
    return start;
  };
  const at = (s: number, k: number, i: number) => s + k * nt + (i % nt);
  // Quad strip between rows; `out` picks winding so normals face away from the material.
  const surface = (s: number, out: boolean) => {
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nt; i++) {
        const a = at(s, k, i), b = at(s, k, i + 1), c = at(s, k + 1, i + 1), d = at(s, k + 1, i);
        if (out) triangles.push(a, b, c, a, c, d);
        else triangles.push(a, c, b, a, d, c);
      }
  };
  const outer = ring(0);
  surface(outer, true);
  if (p.style === 1) {
    const inner = ring(p.wall);
    surface(inner, false);
    for (let i = 0; i < nt; i++) {
      // bottom and top annuli join outer and inner rows
      triangles.push(at(outer, 0, i), at(inner, 0, i), at(inner, 0, i + 1), at(outer, 0, i), at(inner, 0, i + 1), at(outer, 0, i + 1));
      triangles.push(at(outer, nz, i), at(outer, nz, i + 1), at(inner, nz, i + 1), at(outer, nz, i), at(inner, nz, i + 1), at(inner, nz, i));
    }
  } else {
    const cap = (k: number, z: number, up: boolean) => {
      const c = vertices.length / 3;
      vertices.push(0, 0, z);
      for (let i = 0; i < nt; i++) up ? triangles.push(c, at(outer, k, i), at(outer, k, i + 1)) : triangles.push(c, at(outer, k, i + 1), at(outer, k, i));
    };
    cap(0, 0, false);
    cap(nz, p.height, true);
  }
  return { vertices, triangles };
}

/** Radius of a hole shape (mm) in direction φ, for a tile w × h mm and size fraction s. */
function holeR(pattern: number, phi: number, w: number, h: number, s: number) {
  const a = (s * Math.min(w, h)) / 2;
  if (pattern === 2) { const A = a * Math.cos(Math.PI / 6), x = (((phi % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6; return A / Math.cos(x); }
  if (pattern === 3) return 1 / (Math.abs(Math.cos(phi)) / ((s * w) / 2) + Math.abs(Math.sin(phi)) / ((s * h) / 2));
  if (pattern === 4) { const ax = (s * w) / 4, ay = (s * h) / 2; return 1 / Math.hypot(Math.cos(phi) / ax, Math.sin(phi) / ay); }
  return a;
}

/**
 * Walled shade with holes, meshed directly (no booleans, so it is instant).
 * Everything lives on one (θ, z) lattice: tiles share edge points exactly (also when staggered by half a tile),
 * so the mesh is watertight. Each tile is a ring of quads from its edge to its hole; hole walls join outer and inner.
 */
function perforatedMesh(p: ShadeParams): Mesh {
  const R = shadeRadius(p);
  const C = Math.max(3, Math.round(p.cols ?? 24)), rows = Math.max(1, Math.round(p.rows ?? 8)), b = p.band ?? 10;
  const m = Math.max(4, Math.ceil(((p.ribs || 0) * 6) / C)), mz = 4; // points per half tile edge (θ follows the ribs)
  const NT = C * 2 * m, dT = (2 * Math.PI) / NT, rh = (p.height - 2 * b) / rows, nb = Math.max(1, Math.ceil(b / 3));
  const zs: number[] = [];
  for (let k = 0; k <= nb; k++) zs.push((b * k) / nb);
  for (let j = 0; j < rows; j++) for (let k = 1; k <= 2 * mz; k++) zs.push(b + j * rh + (k * rh) / (2 * mz));
  for (let k = 1; k <= nb; k++) zs.push(p.height - b + (b * k) / nb);
  const top = zs.length - 1;
  const vertices: number[] = [], triangles: number[] = [];
  const put = (th: number, z: number, dr: number) => { const r = R(th, z) - dr; vertices.push(r * Math.cos(th), r * Math.sin(th), z); return vertices.length / 3 - 1; };
  const lattice = new Map<number, number>();
  const lat = (s: number, i: number, L: number) => {
    const ii = ((i % NT) + NT) % NT, key = (s * zs.length + L) * NT + ii;
    let v = lattice.get(key);
    if (v === undefined) lattice.set(key, (v = put(ii * dT, zs[L], s ? p.wall : 0)));
    return v;
  };
  // Quad a-b-c-d counter-clockwise in (θ, z) seen from outside; inner surface gets the reverse winding.
  const quad = (s: number, a: number, b2: number, c: number, d: number) => (s ? triangles.push(a, c, b2, a, d, c) : triangles.push(a, b2, c, a, c, d));
  const grid = (L0: number, L1: number) => {
    for (let s = 0; s < 2; s++) for (let L = L0; L < L1; L++) for (let i = 0; i < NT; i++) quad(s, lat(s, i, L), lat(s, i + 1, L), lat(s, i + 1, L + 1), lat(s, i, L + 1));
  };
  grid(0, nb);
  grid(top - nb, top);
  const ligament = Math.max(0.8, p.wall);
  for (let j = 0; j < rows; j++) {
    const L0 = nb + j * 2 * mz, sizeAt = (p.holeBottom ?? 0.55) + ((p.holeTop ?? 0.55) - (p.holeBottom ?? 0.55)) * (rows > 1 ? j / (rows - 1) : 0.5);
    for (let c = 0; c < C; c++) {
      const i0 = c * 2 * m + (p.stagger && j % 2 ? m : 0);
      const edge: [number, number][] = []; // (θ index, level) round the tile, counter-clockwise
      for (let k = 0; k < 2 * m; k++) edge.push([i0 + k, L0]);
      for (let k = 0; k < 2 * mz; k++) edge.push([i0 + 2 * m, L0 + k]);
      for (let k = 0; k < 2 * m; k++) edge.push([i0 + 2 * m - k, L0 + 2 * mz]);
      for (let k = 0; k < 2 * mz; k++) edge.push([i0, L0 + 2 * mz - k]);
      const thc = (i0 + m) * dT, zc = zs[L0 + mz], rc = R(thc, zc);
      const w = rc * 2 * m * dT, h = rh;
      const hole = edge.map(([i, L]) => {
        const dx = (i * dT - thc) * rc, dy = zs[L] - zc, d = Math.hypot(dx, dy), phi = Math.atan2(dy, dx);
        const r = Math.max(0.05 * d, Math.min(holeR(p.pattern!, phi, w, h, sizeAt), d - ligament)); // tiny tiles keep a pinhole rather than fold
        return [thc + ((r / d) * dx) / rc, zc + (r / d) * dy] as [number, number];
      });
      const n = edge.length;
      const [po, pi] = [0, 1].map((s) => {
        const B = edge.map(([i, L]) => lat(s, i, L)), P = hole.map(([th, z]) => put(th, z, s ? p.wall : 0));
        for (let q = 0; q < n; q++) quad(s, B[q], B[(q + 1) % n], P[(q + 1) % n], P[q]);
        return P;
      });
      for (let q = 0; q < n; q++) { const q1 = (q + 1) % n; triangles.push(po[q], po[q1], pi[q1], po[q], pi[q1], pi[q]); }
    }
  }
  for (let i = 0; i < NT; i++) {
    // bottom and top annuli join outer and inner (same winding as shadeMesh)
    triangles.push(lat(0, i, 0), lat(1, i, 0), lat(1, i + 1, 0), lat(0, i, 0), lat(1, i + 1, 0), lat(0, i + 1, 0));
    triangles.push(lat(0, i, top), lat(0, i + 1, top), lat(1, i + 1, top), lat(0, i, top), lat(1, i + 1, top), lat(1, i, top));
  }
  return { vertices, triangles };
}
