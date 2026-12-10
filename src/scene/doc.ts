import { useRef, useState } from "react";
import { lampById, lampTypes } from "../lamps";
import { defaults, maxOf, type Params } from "../lamps/types";
import { DEFAULT_DESIGN, type Design } from "../designer/design";
import { HOLDERS, PRINTERS, type Dims, type Mount } from "../hardware/library";

export type Lamp = { id: string; name: string; typeId: string; params: Params; design?: Design; at: [number, number]; rotZ: number; hidden?: boolean };
export type Doc = { name: string; lamps: Lamp[]; active: string };
export type HwState = { holderId: string; mount: Mount; printerId: string; holeComp: number; bed: [number, number, number]; overrides: Record<string, Partial<Dims>> };

export const hwDefault: HwState = { holderId: HOLDERS[0].id, mount: HOLDERS[0].mounts[0], printerId: PRINTERS[0].id, holeComp: PRINTERS[0].holeComp, bed: PRINTERS[0].bed, overrides: {} };

/** Hardware settings from storage or a project file: anything that doesn't name a known holder / mount / printer falls back. */
export function validHw(x: unknown): HwState {
  const s = { ...hwDefault, ...(x && typeof x === "object" ? x : {}) } as HwState;
  const h = HOLDERS.find((y) => y.id === s.holderId);
  if (!h || !h.mounts.includes(s.mount) || !PRINTERS.some((p) => p.id === s.printerId)) return hwDefault;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const overrides: HwState["overrides"] = {};
  for (const hd of HOLDERS) {
    const o = (s.overrides as Record<string, Record<string, unknown>>)?.[hd.id];
    if (!o || typeof o !== "object") continue;
    overrides[hd.id] = Object.fromEntries(Object.keys(hd.dims).filter((k) => typeof o[k] === "number").map((k) => [k, num(o[k], 0, 1000, 0)]));
  }
  return { holderId: s.holderId, mount: s.mount, printerId: s.printerId, holeComp: num(s.holeComp, 0, 2, hwDefault.holeComp), bed: [0, 1, 2].map((i) => num(Array.isArray(s.bed) ? s.bed[i] : undefined, 50, 2000, hwDefault.bed[i])) as HwState["bed"], overrides };
}

let seq = 0;
export const newId = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;
export function newLamp(typeId: string, at: [number, number] = [0, 0], params?: Params, name?: string): Lamp {
  const t = lampById(typeId);
  return { id: newId(), name: name ?? t.label, typeId, params: params ?? defaults(t), design: typeId === "designer" ? DEFAULT_DESIGN : undefined, at, rotZ: 0 };
}
export const newDoc = (): Doc => { const l = newLamp(lampTypes[0].id); return { name: "Untitled", lamps: [l], active: l.id }; };

/** Every param inside its range (options rounded to a valid index); missing or junk values get the default. */
export function cleanParams(typeId: string, p: unknown): Params {
  const t = lampById(typeId), src = (p && typeof p === "object" ? p : {}) as Record<string, unknown>, out = defaults(t);
  for (const q of t.params) {
    const v = src[q.key];
    if (typeof v !== "number" || !isFinite(v)) continue;
    out[q.key] = Math.min(maxOf(q), Math.max(q.min, q.options ? Math.round(v) : v));
  }
  return out;
}

export const MAX_PROJECT_BYTES = 2_000_000;
export const MAX_LAMPS = 50;
export type Project = { format: "lumos"; version: 1; doc: Doc; hw: HwState };
export const saveProject = (doc: Doc, hw: HwState) => JSON.stringify({ format: "lumos", version: 1, doc, hw } satisfies Project, null, 1);

/** A project file is untrusted input: check its shape, drop unknown lamp types, clamp every value. Throws with a message for the user. */
export function loadProject(text: string): { doc: Doc; hw: HwState } {
  if (text.length > MAX_PROJECT_BYTES) throw new Error("Project file is over 2 MB.");
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { throw new Error("Not a Lumos project (not JSON)."); }
  if (!j || j.format !== "lumos") throw new Error("Not a Lumos project file.");
  if (j.version !== 1) throw new Error(`Project version ${String(j.version)} is not supported.`);
  const d = j.doc as Record<string, unknown> | undefined;
  return { doc: cleanDoc(d), hw: validHw(j.hw) };
}

export function cleanDoc(d: Record<string, unknown> | undefined): Doc {
  const raw = Array.isArray(d?.lamps) ? (d!.lamps as Record<string, unknown>[]) : [];
  if (raw.length > MAX_LAMPS) throw new Error(`Project has ${raw.length} lamps; the limit is ${MAX_LAMPS}.`);
  const fin = (v: unknown, lim: number) => (typeof v === "number" && isFinite(v) ? Math.min(lim, Math.max(-lim, v)) : 0);
  const ids = new Set<string>();
  const lamps: Lamp[] = raw.filter((l) => l && typeof l.typeId === "string" && lampTypes.some((t) => t.id === l.typeId)).map((l) => {
    const typeId = l.typeId as string;
    let id = typeof l.id === "string" && /^[\w-]{1,40}$/.test(l.id) ? l.id : newId();
    if (ids.has(id)) id = newId();
    ids.add(id);
    const at = Array.isArray(l.at) ? l.at : [];
    return {
      id, typeId, params: cleanParams(typeId, l.params),
      name: typeof l.name === "string" && l.name.trim() ? l.name.slice(0, 60) : lampById(typeId).label,
      design: typeId === "designer" ? (Array.isArray(l.design) ? (l.design as Design) : DEFAULT_DESIGN) : undefined,
      at: [fin(at[0], 10000), fin(at[1], 10000)], rotZ: fin(l.rotZ, 360), hidden: l.hidden === true || undefined,
    };
  });
  if (!lamps.length) throw new Error("The project has no lamps Lumos knows.");
  const active = lamps.some((l) => l.id === d?.active) ? (d!.active as string) : lamps[0].id;
  return { name: typeof d?.name === "string" && d.name.trim() ? d.name.slice(0, 60) : "Untitled", lamps, active };
}

// ---------- Undo / redo ----------
export type History<T> = { past: T[]; now: T; future: T[] };
export const LIMIT = 100;
/** New state; `merge` folds it into the last step (a slider drag is one undo step). */
export const push = <T>(h: History<T>, now: T, merge: boolean): History<T> =>
  now === h.now ? h : { past: merge ? h.past : [...h.past, h.now].slice(-LIMIT), now, future: [] };
export const undo = <T>(h: History<T>): History<T> => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h);
export const redo = <T>(h: History<T>): History<T> => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h);

export const COALESCE_MS = 400;
export function useHistory<T>(init: () => T) {
  const [h, setH] = useState<History<T>>(() => ({ past: [], now: init(), future: [] }));
  const last = useRef(0);
  /** `step: false` = merge with the previous change if it came within 400 ms (drags, typing). */
  const set = (f: (t: T) => T, step = false) => {
    const t = performance.now(), merge = !step && t - last.current < COALESCE_MS;
    last.current = step ? 0 : t;
    setH((x) => push(x, f(x.now), merge));
  };
  return {
    now: h.now, set, canUndo: h.past.length > 0, canRedo: h.future.length > 0,
    undo: () => { last.current = 0; setH(undo); }, redo: () => { last.current = 0; setH(redo); },
  };
}

// ---------- Autosave ----------
const DOC_KEY = "lumos.doc.v1";
export function loadSaved(): Doc {
  try {
    const s = localStorage.getItem(DOC_KEY);
    if (s) return cleanDoc(JSON.parse(s));
    // Phase-9 designer layout lived in its own key: keep it for the first designer lamp.
    const d = JSON.parse(localStorage.getItem("lumos.design.v1") ?? "null");
    const doc = newDoc();
    if (Array.isArray(d)) doc.lamps.push({ ...newLamp("designer", [400, 0]), design: d });
    return doc;
  } catch {
    return newDoc();
  }
}
export const autosave = (d: Doc) => { try { localStorage.setItem(DOC_KEY, JSON.stringify(d)); } catch { /* storage off: this visit only */ } };
