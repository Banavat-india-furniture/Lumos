import { SLOPE } from "./print";
// Decorative shade surface as a pure function: r(θ, z). Meshed directly in JS (instant), lofted to B-rep only for STEP export.
export type ShadeParams = {
  height: number;
  bottomD: number;
  topD: number;
  bulge: number; // mm added to the radius at the bulge point (negative = waist)
  ribs: number; // rib count, 0 = smooth
  ribDepth: number; // mm, peak-to-centre
  twist: number; // degrees the ribs turn from bottom to top
  style: number; // 0 = vase mode (spiral, one line of `wall`), 1 = walled; both mesh as an open shell `wall` thick
  wall: number; // mm
  // Perforation (optional; a pattern always prints walled: vase mode cannot have holes)
  pattern?: number; // 0 none, 1 round, 2 hex, 3 diamond, 4 oval slot
  cols?: number; // tiles around
  rows?: number; // tiles up
  holeBottom?: number; // hole size as a fraction of the tile, at the lowest row
  holeTop?: number; // … at the highest row
  stagger?: number; // 1 = odd rows shifted half a tile
  band?: number; // mm of solid wall kept at each end
  // Form tools (all optional: left out, the shape is the plain taper + sine bulge above)
  bulgeAt?: number; // 0..1, height of the bulge point (0 or 1 = dome / mushroom cap)
  bulgeShape?: number; // 0 sine, 1 round (circular arc: globe, dome), 2 straight (diamond, kink)
  tiers?: number; // repeated lobes up the height (stacks, accordions, steps)
  tierDepth?: number; // mm, lobe amplitude (negative = grooves)
  tierShape?: number; // 0 bubble, 1 zigzag, 2 sawtooth (pagoda), 3 step
  footH?: number; footD?: number; neckH?: number; neckD?: number; // bands at z = 0 (foot, then neck above it)
  collarH?: number; collarD?: number; collarFlare?: number; // band at the far end, flaring by collarFlare mm (radius)
  sides?: number; // cross-section: 0 round, 3..12 polygon (Ø is across flats)
  corner?: number; // polygon corner radius as a fraction of the half-width, 0..1
  sectionRot?: number; // degrees
  wave?: number; // rib waveform: 0 flute (cos), 1 pleat (sharp), 2 tooth / fin, 3 groove, 4 scallop
  duty?: number; // tooth / groove width as a fraction of the rib pitch
  ribScale?: number; // 1 = rib depth follows the radius (pleats that close up at narrow ends)
  texFrom?: number; texTo?: number; // 0..1, height band that carries ribs and relief
  relief?: number; // embossed pattern: 0 none, 1 diamonds, 2 scales, 3 chevron, 4 bands, 5 studs
  reliefCols?: number; reliefRows?: number; reliefDepth?: number;
};

export const patternOptions = ["None", "Round", "Hex", "Diamond", "Oval slot"];
export const bulgeShapeOptions = ["Sine", "Round (globe, dome)", "Straight (diamond)"];
export const tierShapeOptions = ["Bubble", "Zigzag", "Sawtooth (pagoda)", "Step"];
export const SIDES = [0, 3, 4, 5, 6, 7, 8, 10, 12];
export const sidesOptions = ["Round", "Triangle", "Square", "Pentagon", "Hexagon", "Heptagon", "Octagon", "10-gon", "12-gon"];
export const waveOptions = ["Flute", "Pleat (sharp)", "Tooth / fin", "Groove", "Scallop"];
export const reliefOptions = ["None", "Diamonds", "Scales", "Chevron", "Bands", "Studs"];
export const perforated = (p: ShadeParams) => (p.pattern ?? 0) > 0;

export type Mesh = { vertices: number[]; triangles: number[] };

export const shadeOptions = ["Vase mode (spiral)", "Walled"];

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const frac = (x: number) => x - Math.floor(x);

/** Radius profile along z (round section, no texture). */
export function profileRadius(p: ShadeParams) {
  const rb = p.bottomD / 2, rt = p.topD / 2, H = p.height;
  const a = clamp(p.bulgeAt ?? 0.5, 0, 1), shape = p.bulgeShape ?? 0;
  const g = (t: number) => (shape === 1 ? Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) : shape === 2 ? t : Math.sin((Math.PI * t) / 2));
  const bump = (u: number) => (u <= a ? (a > 0 ? g(u / a) : 1) : a < 1 ? g((1 - u) / (1 - a)) : 1);
  const N = Math.round(p.tiers ?? 0), td = p.tierDepth ?? 0, ts = p.tierShape ?? 0;
  const tier = (u: number) => {
    const f = frac(u * N);
    if (ts === 1) return 1 - Math.abs(2 * f - 1);
    if (ts === 2) return 1 - f;
    if (ts === 3) return clamp((0.5 - Math.abs(f - 0.5)) / 0.06, 0, 1); // flat step with short 45°-ish risers
    return Math.sqrt(Math.sin(Math.PI * f)); // bubble: round lobes meeting in a crease
  };
  const fH = p.footH ?? 0, nH = p.neckH ?? 0, cH = p.collarH ?? 0;
  const z0 = fH + nH, z1 = H - cH;
  return (z: number) => {
    if (z < fH) return (p.footD ?? p.bottomD) / 2;
    if (z < z0) return (p.neckD ?? p.bottomD) / 2;
    if (z > z1 && cH > 0) return (p.collarD ?? p.topD) / 2 + (p.collarFlare ?? 0) * ((z - z1) / cH);
    const u = z1 > z0 ? clamp((z - z0) / (z1 - z0), 0, 1) : 0;
    return rb + (rt - rb) * u + p.bulge * bump(u) + (N > 0 ? td * tier(u) : 0);
  };
}

/** Cross-section multiplier: 1 on a circle; polygon of `sides` with flats at 1 and rounded corners. */
function sectionOf(p: ShadeParams) {
  const n = p.sides ?? 0;
  if (n < 3) return () => 1;
  const seg = (2 * Math.PI) / n, rot = ((p.sectionRot ?? 0) * Math.PI) / 180, rho = clamp(p.corner ?? 0, 0, 1);
  const ai = 1 - rho, s = ai * Math.tan(Math.PI / n); // inner polygon apothem / half side, then offset by rho
  return (th: number) => {
    const x = frac((th - rot) / seg) * seg - seg / 2, c = Math.cos(x), sn = Math.abs(Math.sin(x));
    const t = 1 / c;
    if (t * sn <= s + 1e-12 || rho === 0) return t;
    const dc = c * ai + sn * s; // ray hits the corner arc around (ai, s)
    return dc + Math.sqrt(Math.max(0, dc * dc - (ai * ai + s * s) + rho * rho));
  };
}

function waveOf(p: ShadeParams) {
  const w = p.wave ?? 0, half = clamp(p.duty ?? 0.3, 0.02, 0.95) / 2, e = 0.03;
  const tooth = (f: number) => clamp((half - Math.min(f, 1 - f)) / e, -1, 1);
  if (w === 1) return (ph: number) => 4 * Math.abs(frac(ph / (2 * Math.PI)) - 0.5) - 1;
  if (w === 2) return (ph: number) => tooth(frac(ph / (2 * Math.PI)));
  if (w === 3) return (ph: number) => -tooth(frac(ph / (2 * Math.PI)));
  if (w === 4) return (ph: number) => 2 * Math.abs(Math.cos(ph / 2)) - 1;
  return Math.cos;
}

/** Embossed relief, 0..1, on tile coords (a around, b up). */
function reliefOf(kind: number) {
  return (a: number, b: number) => {
    const j = Math.floor(b), stag = kind !== 3 && kind !== 4 && j % 2 ? 0.5 : 0;
    const x = frac(a + stag), y = frac(b), dx = 2 * x - 1, dy = 2 * y - 1;
    if (kind === 1) { const v = clamp(1 - (Math.abs(dx) + Math.abs(dy)), 0, 1); return v * (2 - v); }
    if (kind === 2) return Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)) * (1 - 0.6 * y);
    if (kind === 3) return 1 - Math.abs(2 * frac(b + Math.abs(x - 0.5)) - 1);
    if (kind === 4) return 0.5 + 0.5 * Math.cos(2 * Math.PI * b);
    return Math.sqrt(Math.max(0, 1 - (dx * dx + dy * dy) / 0.49));
  };
}

export function shadeRadius(p: ShadeParams) {
  const H = p.height, tw = (p.twist * Math.PI) / 180;
  const prof = profileRadius(p), sec = sectionOf(p), wave = waveOf(p), rel = reliefOf(p.relief ?? 0);
  const zA = clamp(p.texFrom ?? 0, 0, 1) * H, zB = clamp(p.texTo ?? 1, 0, 1) * H, fade = 2;
  const banded = zA > 0 || zB < H;
  const mask = (z: number) => (banded ? clamp(Math.min(zA > 0 ? (z - zA) / fade : 1, zB < H ? (zB - z) / fade : 1), 0, 1) : 1);
  let rRef = 1;
  if (p.ribScale) for (let k = 0; k <= 64; k++) rRef = Math.max(rRef, prof((H * k) / 64));
  const ribs = p.ribs > 0 && p.ribDepth !== 0, relief = (p.relief ?? 0) > 0 && (p.reliefDepth ?? 0) !== 0;
  const cols = Math.max(1, Math.round(p.reliefCols ?? 16)), rowH = Math.max(1, zB - zA) / Math.max(1, Math.round(p.reliefRows ?? 10));
  return (th: number, z: number) => {
    const u = z / H, rp = prof(z);
    let r = rp * sec(th);
    if (!ribs && !relief) return r;
    const m = mask(z);
    if (m === 0) return r;
    if (ribs) r += m * p.ribDepth * wave(p.ribs * (th + tw * u)) * (p.ribScale ? rp / rRef : 1);
    if (relief) r += m * p.reliefDepth! * rel((th * cols) / (2 * Math.PI), (z - zA) / rowH);
    return r;
  };
}

/** Inner (walled) surface: the outer surface eroded by the wall, so ledges, steps and fins keep a real wall thickness. */
const innerSmooth = (p: ShadeParams) => !(p.footH || p.neckH || p.collarH || p.tiers || (p.ribs > 0 && (p.wave ?? 0) > 0) || (p.relief ?? 0) > 0 || (p.sides ?? 0) >= 3);

export function innerRadius(p: ShadeParams, R = shadeRadius(p)) {
  const w = p.wall, smooth = innerSmooth(p);
  if (smooth) return (th: number, z: number) => R(th, z) - w;
  return (th: number, z: number) => {
    const r0 = R(th, z), dt = w / Math.max(5, r0);
    let m = r0;
    for (const a of [-dt, 0, dt]) for (const b of [-w, 0, w]) m = Math.min(m, R(th + a, clamp(z + b, 0, p.height)));
    return m - w;
  };
}

/** Sampled extents of the outer surface. */
export function shadeExtent(p: ShadeParams) {
  const R = shadeRadius(p), nt = 360, nz = 48;
  let bottomMin = Infinity, max = 0, min = Infinity;
  for (let i = 0; i < nt; i++) {
    const th = (2 * Math.PI * i) / nt;
    bottomMin = Math.min(bottomMin, R(th, 0));
    for (let k = 0; k <= nz; k++) { const r = R(th, (p.height * k) / nz); max = Math.max(max, r); min = Math.min(min, r); }
  }
  return { bottomMin, max, min };
}

/** Smallest radius at the bottom edge (spider ring must fit inside it). */
export const shadeBottomMinR = (p: ShadeParams) => (simple(p) ? p.bottomD / 2 - (p.ribs > 0 ? p.ribDepth : 0) : shadeExtent(p).bottomMin);
const simple = (p: ShadeParams) => !(p.footH || p.neckH || p.collarH || p.tiers || (p.wave ?? 0) > 0 || (p.relief ?? 0) > 0 || (p.sides ?? 0) >= 3 || p.texFrom || (p.texTo ?? 1) < 1 || p.ribScale);

/** Throws a readable error for shapes that would fold through themselves. */
export function checkShade(p: ShadeParams) {
  const inner = p.wall;
  if (perforated(p) && p.height - 2 * (p.band ?? 0) < 10) throw new Error(`Shade is too short for its solid rims: height at least ${Math.ceil(2 * (p.band ?? 0) + 10)} mm`);
  if ((p.footH ?? 0) + (p.neckH ?? 0) + (p.collarH ?? 0) > p.height - 5) throw new Error("Foot, neck and collar are too tall for the height: keep them at least 5 mm shorter than it");
  const minR = simple(p) ? Math.min(p.bottomD, p.topD) / 2 + Math.min(0, p.bulge) - (p.ribs > 0 ? p.ribDepth : 0) : shadeExtent(p).min;
  if (minR - inner < 3) throw new Error("Shade ribs/waist are too deep for its diameter: reduce rib depth, bulge, tiers or relief");
}

function resolution(p: ShadeParams) {
  const w = p.wave ?? 0, rel = (p.relief ?? 0) > 0;
  // points per rib: flutes are smooth (normals do the rest), untwisted pleats need only peak and valley, teeth need their edges
  const per = w === 0 ? (p.ribs <= 40 ? 12 : 8) : w === 1 ? (p.twist ? 8 : 6) : w === 4 ? 8 : 10;
  const nt = Math.max(96, p.ribs * per, rel ? Math.round(p.reliefCols ?? 16) * 8 : 0, (p.sides ?? 0) * 24);
  const nz = Math.max(24, Math.round(p.height / 1.5), rel ? Math.round(p.reliefRows ?? 10) * 8 : 0, (p.tiers ?? 0) * 24);
  return { nt: Math.min(720, nt), nz: Math.min(400, nz) };
}

/** Row heights: uniform, plus a row just under each foot / neck / collar edge so those steps stay crisp. */
function levels(p: ShadeParams, nz: number, crisp = true, cuts: number[] = []) {
  const H = p.height, zs = Array.from({ length: nz + 1 }, (_, k) => (H * k) / nz);
  for (const e of ledgeHeights(p)) zs.push(...(crisp ? [e - 0.05, e] : [e]));
  zs.push(...cuts);
  return [...new Set(zs.map((z) => Math.round(z * 1000) / 1000))].sort((a, b) => a - b);
}

/** Heights of the foot, neck and collar edges. */
function ledgeHeights(p: ShadeParams) {
  const H = p.height, fH = p.footH ?? 0, nH = p.neckH ?? 0, cH = p.collarH ?? 0;
  return [fH > 0 ? fH : 0, nH > 0 ? fH + nH : 0, cH > 0 ? H - cH : 0].filter((e) => e > 0.2 && e < H - 0.2);
}

/**
 * (θ, z) sampling for the STEP surface. Smooth forms: a cubic through rows that follow height and twist,
 * denser at the rims. Sharp ones (teeth, pleats, polygons, ledges, tiers, relief) loop when a cubic is forced
 * through a step, so they take the preview mesh's own grid (same points as the STL), joined by flat patches.
 */
export function surfaceGrid(p: ShadeParams) {
  const sharp = (p.wave ?? 0) > 0 || (p.sides ?? 0) > 0 || (p.relief ?? 0) > 0 || ledgeHeights(p).length > 0 || (p.tiers ?? 0) > 0; // tiers meet at creases even as bubbles
  const { nt, nz } = resolution(p);
  if (sharp) return { sharp, nt: Math.min(360, nt), zs: levels(p, Math.min(200, nz)) };
  const twistRows = Math.ceil(((p.ribs * Math.abs(p.twist)) / 360) * 8);
  const zs = levels(p, Math.min(240, Math.max(16, Math.round(p.height / 2), twistRows)));
  // extra rows at the rims, where a round bulge turns vertical
  const H = p.height, rim = [0.1, 0.3, 0.7, 1.2].flatMap((d) => [d, H - d]);
  return { sharp, nt: Math.min(360, nt), zs: [...new Set([...zs, ...rim].map((z) => Math.round(z * 1000) / 1000))].sort((a, b) => a - b) };
}

/** Cable notch in the bottom edge: an arch `w` mm wide and `h` mm high centred on θ = 0 (base shells). */
export type Notch = { w: number; h: number };

/** The printed shade: an open shell `wall` thick (no end caps, so nothing covers the mount). */
export const shadeMesh = (p: ShadeParams, notch?: Notch): Mesh => (checkShade(p), perforated(p) ? perforatedMesh(p) : shell(p, notch)).mesh;

/** A ring of the shell where it is cut into printable sections: outer and inner vertex indices, all the way round. */
type Ring = { z: number; o: number[]; i: number[] };

function shell(p: ShadeParams, notch?: Notch, cuts: number[] = []): { mesh: Mesh; rings: Ring[] } {
  const R = shadeRadius(p);
  const half = notch ? notch.w / 2 / Math.max(10, p.bottomD / 2) : 0; // angular half-width at the bottom radius
  // Elliptic arch with a pointed crown: where the ellipse gets flatter than SLOPE allows, straight lines meet at the top.
  const wx = (notch?.w ?? 0) / 2, nh = notch?.h ?? 0, ft = Math.atan(wx / (nh * SLOPE) || 0), xt = wx * Math.sin(ft), zt = nh * Math.cos(ft), apex = zt + xt / SLOPE || 1;
  const z0 = (th: number) => {
    const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
    if (!notch || a >= half) return 0;
    const x = (a / half) * wx;
    return (x >= xt ? nh * Math.sqrt(1 - (x / wx) ** 2) : zt + (xt - x) / SLOPE) * (nh / apex); // scaled: the tip stays at h
  };
  const { nt } = resolution(p), zs = levels(p, resolution(p).nz, true, cuts), nz = zs.length - 1;
  const vertices: number[] = [];
  const triangles: number[] = [];
  // Outer radius on the grid, once; the walled inner surface is a min-filter of it (erosion by the wall).
  const TH = Array.from({ length: nt }, (_, i) => (2 * Math.PI * i) / nt);
  const Z = (k: number, i: number) => { const zb = z0(TH[i]); return zb + ((p.height - zb) * zs[k]) / p.height; };
  const Ro = zs.map((_, k) => Float64Array.from(TH, (th, i) => R(th, Z(k, i))));
  const ring = (rad: Float64Array[]) => {
    const start = vertices.length / 3;
    for (let k = 0; k <= nz; k++)
      for (let i = 0; i < nt; i++) { const r = rad[k][i], th = TH[i]; vertices.push(r * Math.cos(th), r * Math.sin(th), Z(k, i)); }
    return start;
  };
  const innerGrid = () => {
    const w = p.wall;
    if (innerSmooth(p)) return Ro.map((row) => row.map((r) => r - w));
    const rowMin = Ro.map((row) => {
      let rmin = Infinity;
      for (const r of row) rmin = Math.min(rmin, r);
      const a = Math.min(Math.floor(nt / 4), Math.ceil(w / (Math.max(5, rmin) * ((2 * Math.PI) / nt))));
      return Float64Array.from(row, (_, i) => { let m = Infinity; for (let j = -a; j <= a; j++) m = Math.min(m, row[(i + j + nt) % nt]); return m; });
    });
    return zs.map((z, k) => {
      let k0 = k, k1 = k;
      while (k0 > 0 && z - zs[k0 - 1] <= w) k0--;
      while (k1 < nz && zs[k1 + 1] - z <= w) k1++;
      return Float64Array.from(rowMin[k], (_, i) => { let m = Infinity; for (let q = k0; q <= k1; q++) m = Math.min(m, rowMin[q][i]); return m - w; });
    });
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
  const outer = ring(Ro);
  surface(outer, true);
  const inner = ring(innerGrid());
  surface(inner, false);
  for (let i = 0; i < nt; i++) {
    // bottom and top annuli join outer and inner rows
    triangles.push(at(outer, 0, i), at(inner, 0, i), at(inner, 0, i + 1), at(outer, 0, i), at(inner, 0, i + 1), at(outer, 0, i + 1));
    triangles.push(at(outer, nz, i), at(outer, nz, i + 1), at(inner, nz, i + 1), at(outer, nz, i), at(inner, nz, i + 1), at(inner, nz, i));
  }
  const rings = cuts.map((z) => {
    const k = zs.indexOf(Math.round(z * 1000) / 1000);
    return { z: zs[k], o: TH.map((_, i) => at(outer, k, i)), i: TH.map((_, i) => at(inner, k, i)) };
  });
  return { mesh: { vertices, triangles }, rings };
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
const perforatedMesh = (p: ShadeParams) => perforatedShell(p);

function perforatedShell(p: ShadeParams, maxH = Infinity): { mesh: Mesh; rings: Ring[] } {
  const R = shadeRadius(p), Ri = innerRadius(p, R);
  const C = Math.max(3, Math.round(p.cols ?? 24)), rows = Math.max(1, Math.round(p.rows ?? 8)), b = p.band ?? 10;
  const m = Math.max(4, Math.ceil(((p.ribs || 0) * 6) / C)), mz = 4; // points per half tile edge (θ follows the ribs)
  const NT = C * 2 * m, dT = (2 * Math.PI) / NT, rh = (p.height - 2 * b) / rows, nb = Math.max(1, Math.ceil(b / 3));
  const zs: number[] = [];
  for (let k = 0; k <= nb; k++) zs.push((b * k) / nb);
  for (let j = 0; j < rows; j++) for (let k = 1; k <= 2 * mz; k++) zs.push(b + j * rh + (k * rh) / (2 * mz));
  for (let k = 1; k <= nb; k++) zs.push(p.height - b + (b * k) / nb);
  const top = zs.length - 1;
  const vertices: number[] = [], triangles: number[] = [];
  const put = (th: number, z: number, dr: number) => { const r = dr ? Ri(th, z) : R(th, z); vertices.push(r * Math.cos(th), r * Math.sin(th), z); return vertices.length / 3 - 1; };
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
  // Cuts go on boundaries between hole rows, where the wall is solid all the way round: the highest one that keeps each section within maxH.
  const js: number[] = [];
  for (let z = 0; p.height - z > maxH; ) {
    let j = Math.floor((z + maxH - b) / rh + 1e-9);
    if (b + j * rh <= z + 1e-6) j++; // a row taller than the printer: the section can't fit anyway
    if (j < 1 || j > rows - 1) break;
    js.push(j);
    z = b + j * rh;
  }
  const rings = js.map((j) => {
    const L = nb + j * 2 * mz, ii = Array.from({ length: NT }, (_, i) => i);
    return { z: zs[L], o: ii.map((i) => lat(0, i, L)), i: ii.map((i) => lat(1, i, L)) };
  });
  return { mesh: { vertices, triangles }, rings };
}

/** Closed ring solid between z0 and z1: outer radius ro(θ, z), inner ri(θ, z). Floors, couplers. */
export function prism(nt: number, ro: (th: number, z: number) => number, ri: (th: number, z: number) => number, z0: number, z1: number): Mesh {
  const vertices: number[] = [], triangles: number[] = [];
  for (const z of [z0, z1])
    for (const f of [ro, ri])
      for (let i = 0; i < nt; i++) { const th = (2 * Math.PI * i) / nt, r = f(th, z); vertices.push(r * Math.cos(th), r * Math.sin(th), z); }
  const v = (l: number, s: number, i: number) => (l * 2 + s) * nt + (i % nt);
  for (let i = 0; i < nt; i++) {
    triangles.push(v(0, 0, i), v(0, 0, i + 1), v(1, 0, i + 1), v(0, 0, i), v(1, 0, i + 1), v(1, 0, i)); // outer side
    triangles.push(v(0, 1, i), v(1, 1, i + 1), v(0, 1, i + 1), v(0, 1, i), v(1, 1, i), v(1, 1, i + 1)); // inner side
    triangles.push(v(0, 0, i), v(0, 1, i), v(0, 1, i + 1), v(0, 0, i), v(0, 1, i + 1), v(0, 0, i + 1)); // bottom
    triangles.push(v(1, 0, i), v(1, 0, i + 1), v(1, 1, i + 1), v(1, 0, i), v(1, 1, i + 1), v(1, 1, i)); // top
  }
  return { vertices, triangles };
}

/** Closed bar along +x from r0 to r1, `w` wide, z ∈ [0, t], turned `a` radians about z: a spider arm. */
export function bar(r0: number, r1: number, w: number, t: number, a: number): Mesh {
  const vertices: number[] = [], c = Math.cos(a), sn = Math.sin(a);
  for (const z of [0, t]) for (const y of [-w / 2, w / 2]) for (const x of [r0, r1]) vertices.push(x * c - y * sn, x * sn + y * c, z);
  // vertex k = x + 2y + 4z; faces wound outward
  const triangles = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
  return { vertices, triangles };
}

const merge = (a: Mesh, b: Mesh): Mesh => {
  const n = a.vertices.length / 3;
  return { vertices: [...a.vertices, ...b.vertices], triangles: [...a.triangles, ...b.triangles.map((t) => t + n)] };
};

/** Cut a shell at its rings: each triangle goes to the section its centre is in, and each cut gets closed by an annulus. */
function split(m: Mesh, rings: Ring[]): Mesh[] {
  const z0 = [0, ...rings.map((r) => r.z)];
  const out = z0.map(() => ({ vertices: [] as number[], triangles: [] as number[], map: new Map<number, number>() }));
  const idx = (s: number, v: number) => {
    const o = out[s];
    let j = o.map.get(v);
    if (j === undefined) { o.map.set(v, (j = o.vertices.length / 3)); o.vertices.push(m.vertices[3 * v], m.vertices[3 * v + 1], m.vertices[3 * v + 2] - z0[s]); }
    return j;
  };
  const T = m.triangles, Z = (v: number) => m.vertices[3 * v + 2];
  for (let t = 0; t < T.length; t += 3) {
    const zc = (Z(T[t]) + Z(T[t + 1]) + Z(T[t + 2])) / 3;
    let s = 0;
    while (s < rings.length && zc > rings[s].z) s++;
    out[s].triangles.push(idx(s, T[t]), idx(s, T[t + 1]), idx(s, T[t + 2]));
  }
  rings.forEach(({ o, i: n }, c) => {
    for (let i = 0; i < o.length; i++) {
      const i1 = (i + 1) % o.length;
      const [a, b] = [c, c + 1];
      out[a].triangles.push(idx(a, o[i]), idx(a, o[i1]), idx(a, n[i1]), idx(a, o[i]), idx(a, n[i1]), idx(a, n[i])); // top of the lower section
      out[b].triangles.push(idx(b, o[i]), idx(b, n[i]), idx(b, n[i1]), idx(b, o[i]), idx(b, n[i1]), idx(b, o[i1])); // bottom of the upper one
    }
  });
  return out.map(({ vertices, triangles }) => ({ vertices, triangles }));
}

export const COUPLER_H = 20, COUPLER_WALL = 1.6, COUPLER_GAP = 0.3;
export type Piece = { name: string; mesh: Mesh; z0: number };

/** Height cuts so no section is taller than `maxH`. */
export const shadeCuts = (p: ShadeParams, maxH: number) => {
  const n = Math.max(1, Math.ceil(p.height / Math.max(20, maxH)));
  return Array.from({ length: n - 1 }, (_, j) => Math.round(((p.height * (j + 1)) / n) * 1000) / 1000);
};

/** Coupler at a cut: a sleeve inside the shade, straight so it slides in, as wide as the narrowest inside over its height. */
export function couplerRadius(p: ShadeParams, z: number) {
  const Ri = innerRadius(p);
  return (th: number) => {
    let m = Infinity;
    for (let d = -COUPLER_H / 2; d <= COUPLER_H / 2; d += 1) m = Math.min(m, Ri(th, clamp(z + d, 0, p.height)));
    return m - COUPLER_GAP;
  };
}

/**
 * The shade as printed: sections no taller than `maxH` (couplers join them), and an optional floor at the spider end:
 * a ring `t` thick from the hole out to the middle of the wall, so it fuses with the wall when sliced.
 * With `spider`, the floor is the spider's rim and a hub (clamped by the holder) hangs in the hole on `arms` bars:
 * all of it prints flat on the bed as one piece with the shade.
 */
export type Spider = { hubR: number; holeR: number; arms: number };
export const ARM_W = 6;
export function shadePieces(p: ShadeParams, floor?: { t: number; holeR: number; spider?: Spider }, maxH = Infinity): Piece[] {
  checkShade(p);
  let { mesh, rings } = perforated(p) ? perforatedShell(p, maxH) : shell(p, undefined, shadeCuts(p, maxH));
  const nt = resolution(p).nt;
  if (floor) {
    const R = shadeRadius(p), ro = (th: number, z: number) => R(th, z) - p.wall / 2;
    for (let i = 0; i < 72; i++) if (ro((2 * Math.PI * i) / 72, 0) < floor.holeR + 1) throw new Error(`Shade spider end needs to be at least ${Math.ceil(2 * (floor.holeR + 1 + p.wall))} mm across for this holder`);
    mesh = merge(mesh, prism(nt, ro, () => floor.holeR, 0, floor.t));
    const sp = floor.spider;
    if (sp) {
      if (sp.hubR + 2 > floor.holeR) throw new Error(`Shade spider end needs to be at least ${Math.ceil(2 * (sp.hubR + 5 + p.wall))} mm across for this holder`);
      mesh = merge(mesh, prism(96, () => sp.hubR, () => sp.holeR, 0, floor.t));
      // arms overlap hub and rim by 1 mm so the slicer fuses them
      for (let k = 0; k < sp.arms; k++) mesh = merge(mesh, bar(sp.hubR - 1, floor.holeR + 1, ARM_W, floor.t, (2 * Math.PI * k) / sp.arms));
    }
  }
  const secs = split(mesh, rings), many = secs.length > 1;
  const z0 = [0, ...rings.map((r) => r.z)];
  return [
    ...secs.map((m, k) => ({ name: many ? `shade-${k + 1}` : "shade", mesh: m, z0: z0[k] })),
    ...rings.map((r, k) => {
      const ro = couplerRadius(p, r.z);
      return { name: `coupler-${k + 1}`, mesh: prism(Math.min(nt, 360), ro, (th) => ro(th) - COUPLER_WALL, 0, COUPLER_H), z0: r.z - COUPLER_H / 2 };
    }),
  ];
}
