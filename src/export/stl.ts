import type { Mesh } from "../shapes/shade";

/** Binary STL from an indexed mesh (units mm). */
export function toSTL({ vertices: v, triangles: t }: Mesh): Uint8Array {
  const n = t.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n);
  const dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let f = 0; f < n; f++) {
    const o = 84 + 50 * f;
    const [a, b, c] = [t[3 * f] * 3, t[3 * f + 1] * 3, t[3 * f + 2] * 3];
    const e1 = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]];
    const e2 = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(...nrm) || 1;
    nrm.forEach((x, i) => dv.setFloat32(o + 4 * i, x / len, true));
    [a, b, c].forEach((idx, j) => { for (let i = 0; i < 3; i++) dv.setFloat32(o + 12 + 12 * j + 4 * i, v[idx + i], true); });
  }
  return new Uint8Array(buf);
}
