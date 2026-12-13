import type { Pose, Vec3 } from "../lamps/types";

/** Assembled centre of a part: its print-orientation box centre, turned by the pose (flip or Euler XYZ in degrees), then moved to `at`. */
export const poseCenter = (bbox: [number[], number[]], pose: Pose = {}): Vec3 => posePoint([0, 1, 2].map((i) => (bbox[0][i] + bbox[1][i]) / 2) as Vec3, pose);

/** Assembled box of a part: its 8 print-orientation corners placed by the pose. */
export function poseBox(bbox: [number[], number[]], pose: Pose = {}): [Vec3, Vec3] {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const q = posePoint([bbox[k & 1][0], bbox[(k >> 1) & 1][1], bbox[k >> 2][2]], pose);
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); }
  }
  return [lo, hi];
}

export function posePoint(v: Vec3, pose: Pose = {}): Vec3 {
  let [x, y, z] = v;
  if (pose.rot) {
    const [a, b, c] = pose.rot.map((d) => (d * Math.PI) / 180);
    // three.js Euler "XYZ" is the matrix Rx·Ry·Rz: a vector turns about z first, then y, then x
    [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
    [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
    [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  } else if (pose.flip) [y, z] = [-y, -z];
  const at = pose.at ?? [0, 0, 0];
  return [x + at[0], y + at[1], z + at[2]];
}

/**
 * Exploded-view offsets: along the axis the centres spread most, the lowest item stays and each next one
 * moves one gap further, so stacked pieces (sections, couplers, mounts) separate in order.
 */
export function explode(centres: Vec3[]): Vec3[] {
  if (centres.length < 2) return centres.map(() => [0, 0, 0]);
  const spread = [0, 1, 2].map((k) => Math.max(...centres.map((c) => c[k])) - Math.min(...centres.map((c) => c[k])));
  const ax = spread[2] >= Math.max(spread[0], spread[1]) * 0.5 ? 2 : spread[1] > spread[0] ? 1 : 0; // vertical wins unless clearly flatter
  const gap = Math.max(40, 0.15 * spread[ax]);
  const s = ax === 1 ? -1 : 1; // along y (wall lamps, out = −y) the part at the wall stays
  const order = centres.map((c, i) => [s * c[ax], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Vec3[] = centres.map(() => [0, 0, 0]);
  order.forEach(([, i], rank) => { out[i][ax] = s * rank * gap || 0; });
  return out;
}
