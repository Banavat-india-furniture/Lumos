import type { Assembly, Params } from "../lamps/types";
import { PLUG_LEAD } from "../lamps/common";

/** PLA density, g/cm³. */
export const PLA = 1.24;

/** Signed volume of a closed triangle mesh (mm³); negative when the triangles face inward. */
export function meshVolume(v: ArrayLike<number>, t: ArrayLike<number>): number {
  let vol = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    vol += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return vol / 6;
}

/** Grams of PLA for a part printed solid (shade walls are solid anyway; thick parts print lighter with infill). */
export const grams = (vol: number) => (Math.abs(vol) / 1000) * PLA;

/** Cable in the lamp: the drawn path plus the lead past it (plug cord or box slack), in mm. */
export const cableLength = (a: Assembly) => a.wire.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - a.wire[i][0], q[1] - a.wire[i][1], q[2] - a.wire[i][2]), 0) + (a.lead ?? 0);

/** Bought parts to finish the lamp: [item, quantity]. */
export function hardwareList(a: Assembly | undefined, p: Params, holder: string): [string, string][] {
  if (!a) return [];
  const out: [string, string][] = [[`${holder} lamp holder with shade ring`, "1"], ["LED bulb", "1"]];
  if (a.wire.length > 1 || a.lead) out.push(["2-core flex cable, 0.75 mm²", `${(Math.ceil(cableLength(a) / 100) / 10).toFixed(1)} m`]);
  if (a.lead === PLUG_LEAD) out.push(["Plug and in-line switch", "1"]);
  if (p.screwD) out.push([`Ceiling bracket screws Ø${p.screwD} mm, with plugs`, "2"]);
  if (p.boxScrewD) out.push([`Junction-box screws Ø${p.boxScrewD} mm`, "2"]);
  if (a.lead && a.lead !== PLUG_LEAD) out.push(["Terminal block (connector)", "1"]);
  return out;
}
