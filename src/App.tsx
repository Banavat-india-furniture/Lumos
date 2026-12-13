import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BufferAttribute, BufferGeometry } from "three";
import { zipSync } from "fflate";
import { lampById, lampTypes } from "./lamps";
import { defaults, maxOf, type Param, type Params, type Pose, type Vec3 } from "./lamps/types";
import { bedFit, MIN_OVERHANG_AREA, MIN_WALL, overhangs, thinWalls } from "./cad/printability";
import { FILAMENTS } from "./catalogue/filaments";
import { CataloguePanel } from "./catalogue/CataloguePanel";
import type { ExportPart, PreviewPart } from "./cad/build";
import { to3MF } from "./export/threemf";
import { DEFAULT_DESIGN, type Design } from "./designer/design";
import { DesignerPanel, Ghost } from "./designer/DesignerPanel";
import { SamplePanel } from "./sample/SamplePanel";
import { Panel, usePanelSizes } from "./ui/Shell";
import { Icon, type IconName } from "./ui/icons";
import { MenuBar, type Menu } from "./ui/MenuBar";
import { Dialog } from "./ui/Dialog";
import { CAMERA_DEFAULT, TRANSLUCENT, Viewport, type CameraSettings, type Sel, type Shading, type Shown, type Tool, type View } from "./scene/Viewport";
import { grams, hardwareList, meshVolume } from "./scene/bom";
import { autosave, loadProject, loadSaved, MAX_PROJECT_BYTES, newDoc, newId, newLamp, saveProject, useHistory, validHw, type Doc, type HwState, type Lamp } from "./scene/doc";
import type { Mesh } from "./shapes/shade";
import { DIM_LABELS, HOLDERS, MOUNT_DIMS, MOUNT_LABELS, PRINTERS, type Dims, type FitCtx, type Mount } from "./hardware/library";

const HW_KEY = "lumos.hw.v1";
const loadHw = (): HwState => { try { return validHw(JSON.parse(localStorage.getItem(HW_KEY) ?? "{}")); } catch { return validHw({}); } };

const hasWebGL = !!document.createElement("canvas").getContext("webgl2");
const worker = new Worker(new URL("./cad/worker.ts", import.meta.url), { type: "module" });
type Job = { typeId: string; params: Params; ctx: FitCtx; design?: Design };
const waiting = new Map<number, { ok: (v: never) => void; fail: (e: Error) => void }>();
let nextId = 0;
worker.onmessage = (e) => {
  const w = waiting.get(e.data.id);
  waiting.delete(e.data.id);
  if (e.data.error) w?.fail(new Error(e.data.error));
  else w?.ok(e.data.result as never);
};
function call<T>(kind: "preview" | "export", job: Job): Promise<T> {
  const id = ++nextId;
  return new Promise<T>((ok, fail) => {
    waiting.set(id, { ok: ok as (v: never) => void, fail });
    worker.postMessage({ id, kind, ...job });
  });
}

type Downloads = { save(r: { filename: string; data: Blob | Uint8Array }): Promise<unknown> };
const claudeApi = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
const downloadsNs = claudeApi?.use("downloads") as Promise<Downloads | null> | undefined;

// Inside the claude.ai artifact, direct downloads are blocked and only .zip of our formats is allowed.
async function download(data: Blob | Uint8Array, name: string) {
  const dl = await downloadsNs;
  if (dl) {
    if (name.endsWith(".zip")) return dl.save({ filename: name, data });
    const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
    return dl.save({ filename: `${name}.zip`, data: zipSync({ [name]: bytes }) });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data as BlobPart]));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

// STEP samples mesh in their own worker: complex curved STEPs can take minutes, and must not block lamp previews.
const STEP_TIMEOUT = 90_000;
const meshStep = (file: File) =>
  new Promise<Mesh>((ok, fail) => {
    const w = new Worker(new URL("./cad/worker.ts", import.meta.url), { type: "module" });
    const done = () => { clearTimeout(timer); w.terminate(); };
    const timer = setTimeout(() => { done(); fail(new Error("This STEP took over 90 s to mesh (complex curved surfaces). Export an STL from your CAD instead.")); }, STEP_TIMEOUT);
    w.onmessage = (e) => { done(); if (e.data.error) fail(new Error(e.data.error)); else ok(e.data.result); };
    w.onerror = (e) => { done(); fail(new Error(e.message || "STEP import failed")); };
    w.postMessage({ id: 0, kind: "mesh-step", file });
  });

/** Imported sample, drawn see-through at the shade's place for comparison. */
function SampleGhost({ mesh, pose }: { mesh: Mesh; pose: Pose }) {
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(mesh.vertices), 3));
    g.setIndex(mesh.triangles);
    return g;
  }, [mesh]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group position={pose.at ?? [0, 0, 0]} rotation={[pose.flip ? Math.PI : 0, 0, 0]}>
      <mesh geometry={geo} raycast={() => null}><meshBasicMaterial color="#3070d0" transparent opacity={0.3} depthWrite={false} side={2} /></mesh>
    </group>
  );
}

function bboxOf(v: number[]): [number[], number[]] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) { const a = i % 3; if (v[i] < lo[a]) lo[a] = v[i]; if (v[i] > hi[a]) hi[a] = v[i]; }
  return [lo, hi];
}
/** Decorative parts of a lamp as plain meshes (instant; also what an inactive lamp from a file shows until it is built). */
function meshPartsOf(typeId: string, params: Params, ctx: FitCtx): Shown[] {
  return (lampById(typeId).meshParts?.(params, ctx) ?? []).map((m) => ({ name: m.name, pose: m.pose, vertices: m.mesh.vertices, triangles: m.mesh.triangles, bbox: bboxOf(m.mesh.vertices), scale: [1, 1, 1] as Vec3 }));
}

const THEME_KEY = "lumos.theme.v1";
const VIEW_KEY = "lumos.view.v1";
type ViewPrefs = { cam: CameraSettings; shadeOpacity: number };
const loadPrefs = (): ViewPrefs => {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}");
    return { cam: { ...CAMERA_DEFAULT, ...v.cam }, shadeOpacity: typeof v.shadeOpacity === "number" ? v.shadeOpacity : 0.5 };
  } catch { return { cam: CAMERA_DEFAULT, shadeOpacity: 0.5 }; }
};
const COLOUR_GROUP = "Filament colours";
const KINDS: [string, string][] = [["default", "Preview"], ["petg", "PETG Translucent"], ["matte", "PLA Matte"], ["plus", "PLA+"], ["stone", "PLA Stone"], ["wood", "PLA Wood"], ["silk", "PLA Silk"]];
const VIEWS: [View, string, string][] = [["iso", "3/4 view", "0"], ["front", "Front", "1"], ["side", "Side", "3"], ["top", "Top", "7"]];
const SHADINGS: [Shading, string][] = [["solid", "Solid"], ["xray", "X-ray"], ["wire", "Wireframe"]];
const TOOLS: [Tool, string, IconName, string][] = [["select", "Select", "select", "Q"], ["move", "Move", "move", "G"], ["rotate", "Rotate", "rotate", "R"], ["measure", "Measure", "measure", "M"]];
const LAYER = 0.2; // shortcut: printers carry no layer height yet; 0.2 mm is the common FDM default

/** Filament dropdown grouped by material, with a colour chip. */
/** Number box that lets you type freely: a value in range applies as you type, anything else is clamped when you leave the box. */
function NumField({ value, min, max, step, label, commit }: { value: number; min: number; max: number; step: number; label: string; commit: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => { if (text !== null && text.trim() !== "" && isFinite(+text)) commit(Math.min(max, Math.max(min, +text))); setText(null); };
  return (
    <input type="number" min={min} max={max} step={step} value={text ?? value} aria-label={label}
      onChange={(e) => { const t = e.target.value, n = +t; setText(t); if (t.trim() !== "" && isFinite(n) && n >= min && n <= max) commit(n); }}
      onBlur={done} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
}

function ColourSelect({ label, value, set }: { label: string; value: number; set: (i: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="row">
        <span className="chip-swatch" style={{ background: FILAMENTS[value]?.hex }} aria-hidden="true" />
        <select value={value} onChange={(e) => set(+e.target.value)}>
          {KINDS.map(([k, name]) => (
            <optgroup key={k} label={name}>
              {FILAMENTS.map((f, i) => f.kind === k && <option key={f.name} value={i}>{f.name.replace(/^.* · /, "")}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
    </label>
  );
}

const size = (p: Shown) => p.bbox[1].map((v, i) => ((v - p.bbox[0][i]) * p.scale[i]).toFixed(0)).join(" × ");
const slug = (s: string) => s.trim().toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "lamp";

/** Consecutive params with the same group, in order. */
function groupsOf(ps: Param[]): [string, Param[]][] {
  const out: [string, Param[]][] = [];
  for (const p of ps) { const g = p.group ?? ""; if (out.length && out[out.length - 1][0] === g) out[out.length - 1][1].push(p); else out.push([g, [p]]); }
  return out;
}
const groupIcon = (g: string): IconName =>
  /pattern/i.test(g) ? "pattern" : /relief/i.test(g) ? "relief" : /tiers/i.test(g) ? "tiers" : /section/i.test(g) ? "section" : /leg/i.test(g) ? "legs"
    : /base|foot|stem|pole/i.test(g) ? "base" : /shade|form|column|body/i.test(g) ? "form" : /wall|plate|canopy|cord|mount/i.test(g) ? "hardware" : "settings";

export default function App() {
  const hist = useHistory<Doc>(loadSaved);
  const doc = hist.now;
  const act = doc.lamps.find((l) => l.id === doc.active) ?? doc.lamps[0];
  const { typeId, params } = act;
  const type = lampById(typeId);
  const design = act.design ?? DEFAULT_DESIGN;
  const isDesigner = typeId === "designer";
  useEffect(() => autosave(doc), [doc]);

  const setDoc = (f: (d: Doc) => Doc, step = true) => hist.set(f, !step);
  const updateActive = (f: (l: Lamp) => Lamp, step = false) =>
    hist.set((d) => ({ ...d, lamps: d.lamps.map((l) => (l.id === d.active ? f(l) : l)) }), step);
  const setParams = (p: Params, step = false) => updateActive((l) => ({ ...l, params: p }), step);
  const setDesign = (d: Design) => updateActive((l) => ({ ...l, design: d }), true);
  const changeType = (id: string) => updateActive((l) => ({ ...l, typeId: id, params: defaults(lampById(id)), design: id === "designer" ? DEFAULT_DESIGN : undefined, name: lampById(id).label }), true);
  const activate = (id: string) => { if (id !== doc.active) setDoc((d) => ({ ...d, active: id })); };

  const [exact, setExact] = useState<{ job: Job; lamp: string; parts: PreviewPart[] } | null>(null);
  const [status, setStatus] = useState("Loading CAD kernel…");
  const [note, setNote] = useState("");
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 6000); return () => clearTimeout(t); }, [note]);
  const busy = useRef(false);
  const pending = useRef<{ job: Job; lamp: string } | null>(null);
  const [hw, setHw] = useState<HwState>(loadHw);
  const [selected, setSelected] = useState<number | null>(null);
  const [refit, setRefit] = useState(0);
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [overlay, setOverlay] = useState<Mesh | null>(null);
  // Sample values go to the shade params; a lamp type without a shade switches to the table lamp.
  const applySample = (values: Record<string, number>) => {
    const t = type.params.some((p) => p.key === "shadeH") ? type : lampById("table-lamp");
    const next = t === type ? { ...params } : defaults(t), clamped: string[] = [];
    for (const [k, v] of Object.entries(values)) {
      const p = t.params.find((x) => x.key === k);
      if (!p) continue;
      const r = p.options || k === "ribs" ? Math.round(v) : Math.round(v * 10) / 10;
      next[k] = Math.min(p.max, Math.max(p.min, r));
      if (next[k] !== r) clamped.push(`${p.label} ${r} → ${next[k]}`);
    }
    updateActive((l) => ({ ...l, typeId: t.id, params: next, design: undefined }), true);
    return clamped;
  };
  useEffect(() => { try { localStorage.setItem(HW_KEY, JSON.stringify(hw)); } catch { /* storage off: settings last this visit only */ } }, [hw]);
  const holder = HOLDERS.find((h) => h.id === hw.holderId)!;
  const ctx = useMemo<FitCtx>(() => ({
    holder: { ...holder, dims: { ...holder.dims, ...hw.overrides[holder.id] } },
    mount: hw.mount,
    printer: { ...PRINTERS.find((p) => p.id === hw.printerId)!, holeComp: hw.holeComp, bed: hw.bed },
  }), [hw, holder]);
  const assemblyOf = (l: Lamp) => { try { return lampById(l.typeId).assembly?.(l.params, ctx, designOf(l)); } catch { return undefined; } };
  const setDim = (k: keyof Dims, v: number) =>
    setHw({ ...hw, overrides: { ...hw.overrides, [holder.id]: { ...hw.overrides[holder.id], [k]: v } } });

  // At most one preview build in flight; while it runs only the newest slider value is kept, so nothing queues up.
  const runPreview = (job: Job, lamp: string) => {
    if (busy.current) { pending.current = { job, lamp }; return; }
    busy.current = true;
    call<PreviewPart[]>("preview", job)
      .then((p) => { setExact({ job, lamp, parts: p }); setStatus(""); }) // show every finished step: it is newer than what is on screen
      .catch((e) => { if (!pending.current) { setExact(null); setStatus(`Error: ${e.message}`); } }) // never leave stale parts exportable
      .finally(() => {
        busy.current = false;
        const next = pending.current;
        pending.current = null;
        if (next) runPreview(next.job, next.lamp);
      });
  };
  const job: Job = useMemo(() => ({ typeId, params, ctx, design: isDesigner ? design : undefined }), [typeId, params, ctx, isDesigner, design]);
  useEffect(() => runPreview(job, act.id), [job, act.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Decorative parts are plain JS meshes: rebuilt synchronously on every tick, so they never lag.
  const meshParts = useMemo(() => {
    try { return { parts: meshPartsOf(typeId, params, ctx), error: "" }; } catch (e) { return { parts: [] as Shown[], error: (e as Error).message }; }
  }, [typeId, params, ctx]);

  const mine = exact && exact.lamp === act.id && exact.job.typeId === typeId ? exact : null;
  // Exact parts lag the slider by one kernel build; until it lands, stretch the last mesh by the estimated size change.
  const stretch = (name: string): Vec3 => {
    if (!mine || !type.size) return [1, 1, 1];
    try {
      const [a, b] = [type.size(mine.job.params, mine.job.ctx)[name], type.size(params, ctx)[name]];
      return a && b ? (a.map((v, i) => (v > 0 && b[i] > 0 ? b[i] / v : 1)) as Vec3) : [1, 1, 1];
    } catch {
      return [1, 1, 1];
    }
  };
  // A part the new values no longer make (base style switched) disappears now, not when the rebuild lands.
  const current = (name: string) => {
    try { return !type.size || !mine || !(name in type.size(mine.job.params, mine.job.ctx)) || name in type.size(params, ctx); } catch { return true; }
  };
  const warnings = useMemo(() => { try { return type.warn?.(params, ctx) ?? []; } catch { return []; } }, [type, params, ctx]);
  const error = meshParts.error || (status.startsWith("Error") ? status : "");
  // Printability per part, cached by its vertex array (parts are rebuilt objects every render, their meshes are not).
  const printCache = useRef(new WeakMap<object, { faces: number[]; area: number; size: number[] }>());
  const printOf = (q: Shown) => {
    let r = printCache.current.get(q.vertices);
    if (!r) { r = { ...overhangs(q.vertices, q.triangles), size: bedFit(q.vertices, [Infinity, Infinity, Infinity]).size }; printCache.current.set(q.vertices, r); }
    return r;
  };
  // Inactive lamps show the parts they had when last active, so only the active lamp rebuilds while sliders move.
  type Snap = { typeId: string; params: Params; design?: Design; ctx: FitCtx; parts: Shown[] };
  const snaps = useRef(new Map<string, Snap>());
  const meshNames = new Set(meshParts.parts.map((p) => p.name));
  const snap = snaps.current.get(act.id);
  const exactParts: Shown[] = mine
    ? mine.parts.filter((p) => current(p.name)).map((p) => ({ ...p, scale: stretch(p.name) }))
    : snap?.typeId === typeId ? snap.parts.filter((p) => !meshNames.has(p.name)) : [];
  const parts: Shown[] = error ? [] : [...exactParts, ...meshParts.parts];
  if (mine && parts.length) snaps.current.set(act.id, { typeId, params: mine.job.params, design: mine.job.design, ctx: mine.job.ctx, parts });
  // Lamps opened from a file (or changed by undo, or by new hardware) get built one at a time while the kernel is idle.
  const [built, setBuilt] = useState(0);
  const designOf = (l: Lamp) => (l.typeId === "designer" ? l.design : undefined);
  useEffect(() => {
    if (!mine || busy.current) return;
    const l = doc.lamps.find((x) => { const s = snaps.current.get(x.id); return x.id !== act.id && !(s && s.typeId === x.typeId && s.params === x.params && s.design === designOf(x) && s.ctx === ctx); });
    if (!l) return;
    const job = { typeId: l.typeId, params: l.params, ctx, design: designOf(l) };
    let mesh: Shown[] = [];
    try { mesh = meshPartsOf(l.typeId, l.params, ctx); } catch { /* the build reports it */ }
    call<PreviewPart[]>("preview", job)
      .then((p) => snaps.current.set(l.id, { ...job, parts: [...p.map((q) => ({ ...q, scale: [1, 1, 1] as Vec3 })), ...mesh] }))
      .catch(() => snaps.current.set(l.id, { ...job, parts: mesh }))
      .finally(() => setBuilt((n) => n + 1));
  }, [mine, doc.lamps, ctx, built]); // eslint-disable-line react-hooks/exhaustive-deps
  const fallback = useRef(new WeakMap<Lamp, Shown[]>());
  const partsOf = (l: Lamp): Shown[] => {
    if (l.id === act.id) return parts;
    const s = snaps.current.get(l.id);
    if (s?.typeId === l.typeId) return s.parts;
    let m = fallback.current.get(l);
    if (!m) { try { m = meshPartsOf(l.typeId, l.params, ctx); } catch { m = []; } fallback.current.set(l, m); }
    return m;
  };

  const base = slug(act.name) === slug(type.label) ? `${typeId}-${hw.holderId}-${hw.mount}` : slug(act.name);
  const save = (data: Blob | Uint8Array, name: string) =>
    download(data, name).catch((e) => setStatus(`Download not saved: ${e?.message ?? e?.code ?? e}`));
  const withFiles = (use: (files: ExportPart[]) => void) => {
    setStatus("Preparing files…");
    call<ExportPart[]>("export", job)
      .then((f) => { setStatus(""); use(f); })
      .catch((e) => setStatus(`Error: ${e.message}`));
  };
  const savePart = (name: string, fmt: "step" | "stl" | "3mf") =>
    withFiles((files) => {
      const f = files.find((x) => x.name === name)!;
      save(fmt === "3mf" ? to3MF([f]) : f[fmt], `${base}-${name}.${fmt}`);
    });
  const filesOf = async (ex: ExportPart[], stem: string, dir = "") => {
    const files: Record<string, Uint8Array> = { [`${dir}${stem}.3mf`]: to3MF(ex) };
    for (const p of ex) {
      files[`${dir}${stem}-${p.name}.step`] = new Uint8Array(await p.step.arrayBuffer());
      files[`${dir}${stem}-${p.name}.stl`] = new Uint8Array(await p.stl.arrayBuffer());
    }
    return files;
  };
  const zipAll = () => withFiles(async (ex) => save(zipSync(await filesOf(ex, base)), `${base}.zip`));
  const exportScene = async () => {
    try {
      const all: Record<string, Uint8Array> = {};
      for (const [i, l] of doc.lamps.entries()) {
        setStatus(`Preparing lamp ${i + 1} of ${doc.lamps.length}…`);
        const ex = await call<ExportPart[]>("export", { typeId: l.typeId, params: l.params, ctx, design: l.typeId === "designer" ? l.design : undefined });
        Object.assign(all, await filesOf(ex, slug(l.name), `${i + 1}-${slug(l.name)}/`));
      }
      setStatus("");
      save(zipSync(all), `${slug(doc.name)}-scene.zip`);
    } catch (e) { setStatus(`Error: ${(e as Error).message}`); }
  };

  // ---------- Project files ----------
  const savedDoc = useRef<Doc | null>(doc); // a restored session counts as unchanged until edited
  const dirty = savedDoc.current !== doc;
  const openInput = useRef<HTMLInputElement>(null);
  const saveFile = () => { save(new Blob([saveProject(doc, hw)], { type: "application/json" }), `${slug(doc.name)}.lumos`); savedDoc.current = doc; setNote("Project saved"); };
  const openFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (f.size > MAX_PROJECT_BYTES) throw new Error("Project file is over 2 MB.");
      const p = loadProject(await f.text());
      snaps.current.clear();
      setDoc(() => p.doc);
      setHw(p.hw);
      savedDoc.current = null;
      setRefit((n) => n + 1);
      setNote(`Opened ${f.name}: ${p.doc.lamps.length} lamp${p.doc.lamps.length > 1 ? "s" : ""}`);
    } catch (e) { setNote(`Not opened: ${(e as Error).message}`); }
  };

  // ---------- Scene ----------
  const nextAt = (): [number, number] => [Math.max(...doc.lamps.map((l) => l.at[0])) + 350, 0];
  const addLamp = (l: Lamp) => { setDoc((d) => ({ ...d, lamps: [...d.lamps, l], active: l.id })); setSel(null); setRefit((n) => n + 1); };
  const duplicate = () => addLamp({ ...structuredClone(act), id: newId(), name: `${act.name} copy`, at: [act.at[0] + 300, act.at[1]] });
  const remove = () => {
    if (doc.lamps.length < 2) return setNote("A scene keeps at least one lamp");
    setDoc((d) => { const lamps = d.lamps.filter((l) => l.id !== d.active); return { ...d, lamps, active: lamps[Math.max(0, d.lamps.findIndex((l) => l.id === d.active) - 1)].id }; });
    setSel(null);
  };
  const place = (id: string, at: [number, number], rotZ: number) => setDoc((d) => ({ ...d, lamps: d.lamps.map((l) => (l.id === id ? { ...l, at, rotZ } : l)) }));

  // ---------- View state ----------
  const shell = usePanelSizes();
  const [tabA, setTabA] = useState("shape");
  const [tabB, setTabB] = useState("export");
  const [view, setView] = useState<View>("iso");
  const [grid, setGrid] = useState(true);
  const [shading, setShading] = useState<Shading>("solid");
  const [tool, setTool] = useState<Tool>("select");
  const [bulbs, setBulbs] = useState(false);
  const [showOh, setShowOh] = useState(true);
  const [showHw, setShowHw] = useState(true);
  const [exploded, setExploded] = useState(false);
  const [section, setSection] = useState({ on: false, angle: 0, offset: 0 });
  const [slice, setSlice] = useState({ on: false, z: 0 });
  const [sliceRange, setSliceRange] = useState<[number, number] | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [measure, setMeasure] = useState<Vec3[]>([]);
  const [dialog, setDialog] = useState<"" | "camera" | "display" | "keys" | "about">("");
  const [prefs, setPrefs] = useState<ViewPrefs>(loadPrefs);
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(prefs)); } catch { /* storage off */ } }, [prefs]);
  const [fmt, setFmt] = useState<Record<string, "step" | "stl" | "3mf">>({});
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark")); // dark unless the user picked light
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage off */ } }, [theme]);
  const onSliceRange = useCallback((r: [number, number] | null) => {
    // Called after every render of the view: only real changes may set state, or it loops.
    setSliceRange((o) => (o && r && o[0] === r[0] && o[1] === r[1]) || o === r ? o : r);
    if (r) setSlice((s) => (s.z >= r[0] && s.z <= r[1] ? s : { ...s, z: r[1] }));
  }, []);
  const startSlice = () => {
    if (slice.on) return setSlice({ ...slice, on: false });
    if (!sel || sel.lamp !== act.id) { const p = parts.find((q) => TRANSLUCENT.test(q.name)) ?? parts[0]; if (!p) return; setSel({ lamp: act.id, part: p.name }); }
    setSlice({ on: true, z: Infinity });
  };
  const cancel = () => { setTool("select"); setMeasure([]); setSlice({ ...slice, on: false }); };
  const frame = () => setRefit((n) => n + 1);
  const pickView = (v: View) => { setView(v); frame(); };
  const dist = measure.length === 2 ? Math.hypot(...measure[0].map((v, i) => v - measure[1][i])) : null;

  const printWarnings = error ? [] : [
    ...thinWalls(type, params).map((w) => `Wall thinner than ${MIN_WALL} mm: ${w}`),
    ...parts.flatMap((q) => {
      const r = printOf(q), out: string[] = [];
      if (r.area >= MIN_OVERHANG_AREA) out.push(`${q.name}: ${r.area >= 100 ? `${(r.area / 100).toFixed(1)} cm²` : `${r.area.toFixed(0)} mm²`} overhangs past 45° (shown red), may need support`);
      if (!bedFit([0, 0, 0, ...r.size], ctx.printer.bed).fits)
        out.push(`${q.name} is ${r.size.map((s) => Math.round(s)).join(" × ")} mm, bigger than the printer (${ctx.printer.bed.join(" × ")} mm)`);
      return out;
    }),
  ];
  const allWarnings = [...warnings, ...printWarnings];
  const shown = type.params.filter((p) => (!p.show || p.show(params)) && p.group !== COLOUR_GROUP);
  const hasColours = type.params.some((p) => p.key === "shadeColour");

  // ---------- Menus ----------
  const menus: Menu[] = [
    { label: "File", items: [
      { label: "New project", keys: ["Ctrl+Alt+N"], run: () => { snaps.current.clear(); setDoc(() => newDoc()); setSel(null); savedDoc.current = null; setNote("New project"); } },
      { label: "Open project…", keys: ["Ctrl+O"], run: () => openInput.current?.click() },
      { label: "Save project", keys: ["Ctrl+S"], run: saveFile },
      "-",
      { label: "Import sample…", keys: ["Ctrl+I"], run: () => { setTabA("import"); if (shell.sizes.ca) shell.set({ ca: false }); requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".sample input[type=file]")?.click()); } },
      { label: "Export active lamp", sub: [
        ...parts.map((p) => ({ label: `${p.name}: STEP / STL / 3MF`, sub: (["step", "stl", "3mf"] as const).map((f) => ({ label: f.toUpperCase(), run: () => savePart(p.name, f) })) })),
        "-", { label: "All parts (.zip)", keys: ["Ctrl+E"], run: zipAll, disabled: !parts.length },
      ] },
      { label: "Export scene (.zip, folder per lamp)", keys: ["Ctrl+Shift+E"], run: exportScene },
    ] },
    { label: "Edit", items: [
      { label: "Undo", keys: ["Ctrl+Z"], run: hist.undo, disabled: !hist.canUndo },
      { label: "Redo", keys: ["Ctrl+Shift+Z", "Ctrl+Y"], run: hist.redo, disabled: !hist.canRedo },
      "-",
      { label: "Duplicate lamp", keys: ["Shift+D"], run: duplicate },
      { label: "Delete lamp", keys: ["Delete"], run: remove, disabled: doc.lamps.length < 2 },
      { label: "Reset lamp to defaults", run: () => updateActive((l) => ({ ...l, params: defaults(type), design: isDesigner ? DEFAULT_DESIGN : undefined }), true) },
      { label: "Reset measured hardware sizes", run: () => setHw({ ...hw, overrides: { ...hw.overrides, [holder.id]: {} } }) },
      "-",
      { label: "Camera settings…", run: () => setDialog("camera") },
      { label: "Display settings…", run: () => setDialog("display") },
    ] },
    { label: "View", items: [
      { label: "Frame lamp", keys: ["F", "."], run: frame },
      ...VIEWS.map(([v, label, k]) => ({ label, keys: [k], run: () => pickView(v), checked: view === v })),
      "-",
      ...SHADINGS.map(([s, label]) => ({ label: `${label} shading`, run: () => setShading(s), checked: shading === s })),
      { label: "Cycle shading", keys: ["Z"], run: () => setShading(SHADINGS[(SHADINGS.findIndex(([s]) => s === shading) + 1) % 3][0]) },
      "-",
      { label: "Grid", keys: ["Shift+G"], run: () => setGrid(!grid), checked: grid },
      { label: "Section view", keys: ["Shift+S"], run: () => setSection({ ...section, on: !section.on }), checked: section.on },
      { label: "Light bulbs on", keys: ["L"], run: () => setBulbs(!bulbs), checked: bulbs },
      { label: "Overhangs", keys: ["Shift+O"], run: () => setShowOh(!showOh), checked: showOh },
      { label: "Hardware", keys: ["H"], run: () => setShowHw(!showHw), checked: showHw },
      { label: "Exploded view", keys: ["E"], run: () => setExploded(!exploded), checked: exploded },
      "-",
      { label: "Tools panel", keys: ["T"], run: () => shell.set({ ca: !shell.sizes.ca }), checked: !shell.sizes.ca },
      { label: "Output panel", keys: ["N"], run: () => shell.set({ cb: !shell.sizes.cb }), checked: !shell.sizes.cb },
      { label: "Light theme", run: () => setTheme(theme === "dark" ? "light" : "dark"), checked: theme === "light" },
      { label: "Reset layout", run: shell.reset },
    ] },
    { label: "Add", items: [
      ...lampTypes.map((t) => ({ label: t.label, run: () => addLamp(newLamp(t.id, nextAt())) })),
      "-",
      { label: "From catalogue…", run: () => { setTabA("catalogue"); if (shell.sizes.ca) shell.set({ ca: false }); } },
    ] },
    { label: "Tools", items: [
      ...TOOLS.map(([t, label, , k]) => ({ label, keys: [k], run: () => { setTool(t); if (t !== "measure") setMeasure([]); }, checked: tool === t })),
      { label: "Slice selected part", keys: ["S"], run: startSlice, checked: slice.on },
      { label: "Cancel tool", keys: ["Escape"], run: cancel },
      "-",
      { label: "Light Designer (new lamp)", run: () => addLamp(newLamp("designer", nextAt())) },
      { label: "Fit-test piece (new)", run: () => addLamp(newLamp("fit-test", nextAt())) },
    ] },
    { label: "Help", items: [
      { label: "Keyboard shortcuts", keys: ["?"], run: () => setDialog("keys") },
      { label: "About Lumos", run: () => setDialog("about") },
    ] },
  ];

  // ---------- Panels ----------
  const param = (p: Param) => {
    const v = params[p.key] ?? p.default;
    return (
      <label key={p.key} className={`field${v !== p.default ? " changed" : ""}`}>
        <span title={p.label}>{p.label}{p.unit ? ` (${p.unit})` : ""}</span>
        {p.options ? (
          <div className="col">
            <select value={v} onChange={(e) => setParams({ ...params, [p.key]: +e.target.value }, true)}>
              {p.options.map((o, i) => <option key={o} value={i}>{o}</option>)}
            </select>
          </div>
        ) : (
          <div className="row slider">
            <input type="range" min={p.min} max={Math.max(p.max, v)} step={p.step} value={v} aria-label={p.label} onChange={(e) => setParams({ ...params, [p.key]: +e.target.value })} />
            <NumField value={v} min={p.min} max={maxOf(p)} step={p.step} label={`${p.label} value`} commit={(x) => setParams({ ...params, [p.key]: x })} />
          </div>
        )}
      </label>
    );
  };
  const group = (key: string, title: string, icon: IconName, body: React.ReactNode, opts: { open?: boolean; extra?: React.ReactNode; changed?: boolean } = {}) => {
    const open = openGroups[key] ?? !!opts.open;
    return (
      <details key={key} className="group" open={open} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== open) setOpenGroups({ ...openGroups, [key]: o }); }}>
        <summary><Icon name={icon} size={14} /><span className="g-title">{title}</span>{opts.changed && <span className="dot" title="Changed from the default" aria-label="changed" />}{opts.extra}</summary>
        <div className="stack">{body}</div>
      </details>
    );
  };

  const shapeTab = (
    <>
      {isDesigner && <DesignerPanel design={design} setDesign={setDesign} selected={selected} setSelected={setSelected} onReset={() => { setDesign(DEFAULT_DESIGN); setSelected(null); }} />}
      {groupsOf(shown).map(([g, ps], i) => !g ? <div key="_" className="stack">{ps.map(param)}</div>
        : group(`${typeId}:${g}`, g, groupIcon(g), ps.map(param), { open: i === 0, changed: ps.some((p) => (params[p.key] ?? p.default) !== p.default), extra: <small>{ps.length}</small> }))}
    </>
  );

  const sceneTab = (
    <>
      <ul className="outliner" role="listbox" aria-label="Lamps in the scene">
        {doc.lamps.map((l) => (
          <li key={l.id} role="option" aria-selected={l.id === act.id} className={l.id === act.id ? "on" : undefined} onClick={() => activate(l.id)}>
            <Icon name={l.typeId === "designer" ? "shape" : "logo"} size={14} />
            <span className="o-name">{l.name}</span>
            <small>{lampById(l.typeId).label}</small>
            <button className="icon-btn ghost" title={l.hidden ? "Show" : "Hide"} aria-label={`${l.hidden ? "Show" : "Hide"} ${l.name}`} aria-pressed={!l.hidden}
              onClick={(e) => { e.stopPropagation(); setDoc((d) => ({ ...d, lamps: d.lamps.map((x) => (x.id === l.id ? { ...x, hidden: !x.hidden || undefined } : x)) })); }}>
              <Icon name={l.hidden ? "eyeOff" : "eye"} size={14} />
            </button>
          </li>
        ))}
      </ul>
      <div className="row tools-row">
        <select aria-label="Add a lamp" value="" onChange={(e) => e.target.value && addLamp(newLamp(e.target.value, nextAt()))}>
          <option value="">+ Add lamp…</option>
          {lampTypes.map((t) => <option key={t.id} value={t.id}>{t.label.replace(/ \(.*\)$/, "")}</option>)}
        </select>
        <button className="icon-btn" onClick={duplicate} title="Duplicate (Shift+D)" aria-label="Duplicate lamp"><Icon name="copy" /></button>
        <button className="icon-btn" onClick={remove} disabled={doc.lamps.length < 2} title="Delete (Del)" aria-label="Delete lamp"><Icon name="trash" /></button>
      </div>
      {group("scene:obj", act.name, "settings", (
        <>
          <label className="field"><span>Name</span><input type="text" value={act.name} maxLength={60} onChange={(e) => updateActive((l) => ({ ...l, name: e.target.value }))} /></label>
          {(["X", "Y"] as const).map((k, i) => (
            <label key={k} className="field"><span>Position {k} (mm)</span>
              <input type="number" step={5} value={act.at[i]} onChange={(e) => { const at: [number, number] = [...act.at]; at[i] = +e.target.value || 0; updateActive((l) => ({ ...l, at })); }} />
            </label>
          ))}
          <label className="field"><span>Rotation (°)</span><input type="number" step={5} min={-360} max={360} value={act.rotZ} onChange={(e) => updateActive((l) => ({ ...l, rotZ: Math.max(-360, Math.min(360, +e.target.value || 0)) }))} /></label>
        </>
      ), { open: true })}
      {group("scene:project", "Project", "folder", (
        <>
          <label className="field"><span>Name</span><input type="text" value={doc.name} maxLength={60} onChange={(e) => setDoc((d) => ({ ...d, name: e.target.value }), false)} /></label>
          <div className="row two">
            <button onClick={() => openInput.current?.click()}><Icon name="folder" /> Open…</button>
            <button onClick={saveFile}><Icon name="save" /> Save</button>
          </div>
        </>
      ))}
    </>
  );

  const hardwareTab = (
    <>
      <label className="field">
        <span>Lamp holder</span>
        <select value={hw.holderId} onChange={(e) => { const h = HOLDERS.find((x) => x.id === e.target.value)!; setHw({ ...hw, holderId: h.id, mount: h.mounts.includes(hw.mount) ? hw.mount : h.mounts[0] }); }}>
          {HOLDERS.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Mounting</span>
        <select value={hw.mount} onChange={(e) => setHw({ ...hw, mount: e.target.value as Mount })}>
          {holder.mounts.map((m) => <option key={m} value={m}>{MOUNT_LABELS[m]}</option>)}
        </select>
      </label>
      {group("hw:dims", "Measured sizes (mm)", "measure", (
        <>
          {MOUNT_DIMS[hw.mount].map((k) => (
            <label key={k} className="field">
              <span>{DIM_LABELS[k]}</span>
              <input type="number" min={0} step={k === "bossCount" ? 1 : 0.05} value={ctx.holder.dims[k]} onChange={(e) => setDim(k, Math.max(0, +e.target.value))} />
            </label>
          ))}
          <button onClick={() => setHw({ ...hw, overrides: { ...hw.overrides, [holder.id]: {} } })}>Reset to standard</button>
        </>
      ))}
      {group("hw:printer", "Printer", "hardware", (
        <>
          <label className="field">
            <span>Printer type</span>
            <select value={hw.printerId} onChange={(e) => { const pr = PRINTERS.find((p) => p.id === e.target.value)!; setHw({ ...hw, printerId: pr.id, holeComp: pr.holeComp, bed: pr.bed }); }}>
              {PRINTERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span title="Added to every hole Ø">Hole compensation (mm)</span>
            <input type="number" min={0} max={2} step={0.05} value={hw.holeComp} onChange={(e) => setHw({ ...hw, holeComp: Math.min(2, Math.max(0, +e.target.value)) })} />
          </label>
          {(["X", "Y", "Z"] as const).map((a, i) => (
            <label key={a} className="field"><span>Build volume {a} (mm)</span>
              <NumField value={hw.bed[i]} min={50} max={2000} step={1} label={`Build volume ${a}`} commit={(v) => { const bed = [...hw.bed] as HwState["bed"]; bed[i] = v; setHw({ ...hw, bed }); }} />
            </label>
          ))}
        </>
      ))}
    </>
  );

  const exportTab = (
    <>
      {parts.map((p) => (
        <div key={p.name} className="part">
          <strong title={p.name}>{p.name}</strong>
          <small>{size(p)}</small>
          <select aria-label={`${p.name} format`} value={fmt[p.name] ?? "stl"} onChange={(e) => setFmt({ ...fmt, [p.name]: e.target.value as "stl" })}>
            <option value="stl">STL</option><option value="3mf">3MF</option><option value="step">STEP</option>
          </select>
          <button className="icon-btn" onClick={() => savePart(p.name, fmt[p.name] ?? "stl")} title={`Download ${p.name}`} aria-label={`Download ${p.name}`}><Icon name="download" /></button>
        </div>
      ))}
      {parts.length > 0 && <button className="primary wide" onClick={zipAll}><Icon name="zip" /> All parts (.zip)</button>}
      <button className="wide" onClick={exportScene} title="Every lamp, one folder each (Ctrl+Shift+E)"><Icon name="scene" /> Whole scene ({doc.lamps.length} lamp{doc.lamps.length > 1 ? "s" : ""})</button>
    </>
  );

  const opacityField = (
    <label className="field"><span>Shade opacity (%)</span>
      <div className="row slider">
        <input type="range" min={5} max={100} step={1} value={Math.round(prefs.shadeOpacity * 100)} aria-label="Shade opacity" onChange={(e) => setPrefs({ ...prefs, shadeOpacity: +e.target.value / 100 })} />
        <input type="number" min={5} max={100} step={1} value={Math.round(prefs.shadeOpacity * 100)} aria-label="Shade opacity value" onChange={(e) => setPrefs({ ...prefs, shadeOpacity: Math.min(1, Math.max(0.05, +e.target.value / 100)) })} />
      </div>
    </label>
  );
  const coloursTab = (
    <>
      {hasColours ? (
        <>
          <ColourSelect label="Shade" value={params.shadeColour ?? 0} set={(i) => setParams({ ...params, shadeColour: i }, true)} />
          <ColourSelect label="Base & parts" value={params.baseColour ?? 0} set={(i) => setParams({ ...params, baseColour: i }, true)} />
        </>
      ) : null}
      {opacityField}
    </>
  );

  const asm = assemblyOf(act);
  const printed = parts.map((q) => ({ name: q.name, size: size(q), g: grams(meshVolume(q.vertices, q.triangles) * q.scale[0] * q.scale[1] * q.scale[2]) }));
  const bomTab = (
    <>
      <h4 className="bom-h">Printed parts</h4>
      <table className="bom"><tbody>
        {printed.map((r) => <tr key={r.name}><th>{r.name}</th><td>{r.size}</td><td>{r.g.toFixed(0)} g</td></tr>)}
        {printed.length > 1 && <tr className="total"><th>Total PLA</th><td /><td>{printed.reduce((t, r) => t + r.g, 0).toFixed(0)} g</td></tr>}
      </tbody></table>
      <h4 className="bom-h">Hardware</h4>
      <table className="bom"><tbody>
        {hardwareList(asm, params, holder.label.split(" ")[0]).map(([n, q]) => <tr key={n}><th>{n}</th><td>{q}</td></tr>)}
      </tbody></table>
    </>
  );

  const checksTab = (
    <>
      {allWarnings.length ? <ul className="checks">{allWarnings.map((w) => <li key={w}><Icon name="warn" /><span>{w}</span></li>)}</ul>
        : <p className="ok"><Icon name="checks" /> No issues found.</p>}
    </>
  );

  const camDialog = (
    <div className="stack">
      <label className="field"><span>Lens (mm)</span>
        <div className="row slider">
          <input type="range" min={12} max={200} step={1} value={prefs.cam.lens} aria-label="Lens" onChange={(e) => setPrefs({ ...prefs, cam: { ...prefs.cam, lens: +e.target.value } })} />
          <input type="number" min={12} max={200} step={1} value={prefs.cam.lens} aria-label="Lens value" onChange={(e) => setPrefs({ ...prefs, cam: { ...prefs.cam, lens: Math.min(200, Math.max(12, +e.target.value)) } })} />
        </div>
      </label>
      <label className="field"><span>Projection</span>
        <select value={prefs.cam.ortho ? "o" : "p"} onChange={(e) => { setPrefs({ ...prefs, cam: { ...prefs.cam, ortho: e.target.value === "o" } }); frame(); }}>
          <option value="p">Perspective</option><option value="o">Orthographic</option>
        </select>
      </label>
      <label className="field"><span>Clip start (mm)</span><input type="number" min={0.1} max={100} step={0.1} value={prefs.cam.near} onChange={(e) => setPrefs({ ...prefs, cam: { ...prefs.cam, near: Math.min(100, Math.max(0.1, +e.target.value)) } })} /></label>
      <label className="field"><span>Clip end (mm)</span><input type="number" min={1000} max={100000} step={100} value={prefs.cam.far} onChange={(e) => setPrefs({ ...prefs, cam: { ...prefs.cam, far: Math.min(100000, Math.max(1000, +e.target.value)) } })} /></label>
      <button onClick={() => setPrefs({ ...prefs, cam: CAMERA_DEFAULT })}>Reset camera (55 mm)</button>
    </div>
  );
  const keyRows = menus.flatMap((m) => m.items.flatMap((i) => (i === "-" ? [] : i.sub ? i.sub : [i]))).filter((i) => i !== "-" && i.keys) as { label: string; keys: string[] }[];

  const { sizes, portrait } = shell;
  const sliceLayer = sliceRange ? Math.round((Math.min(slice.z, sliceRange[1]) - sliceRange[0]) / LAYER) : 0;
  const layers = sliceRange ? Math.round((sliceRange[1] - sliceRange[0]) / LAYER) : 0;
  return (
    <div className="app" style={{ ["--a" as string]: sizes.ca ? "auto" : `${sizes.a}px`, ["--b" as string]: sizes.cb ? "auto" : `${sizes.b}px` }}>
      <MenuBar menus={menus}>
        <span className="logo" aria-hidden="true"><Icon name="logo" size={14} /></span>
        <span className="project" title={dirty ? "Changed since last save" : "Saved"}>{doc.name}{dirty && <span className="dot" aria-label="unsaved changes" />}</span>
        <button className="icon-btn ghost" onClick={hist.undo} disabled={!hist.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
        <button className="icon-btn ghost" onClick={hist.redo} disabled={!hist.canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
        <label className="type-pick"><span className="sr">Lamp type</span>
          <select value={typeId} onChange={(e) => changeType(e.target.value)} title="Type of the active lamp">
            {lampTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
      </MenuBar>
      <input ref={openInput} type="file" accept=".lumos,.json,application/json" hidden onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ""; }} />

      <Panel side="a" portrait={portrait} active={tabA} setActive={setTabA} size={sizes.a} collapsed={sizes.ca}
        resize={(a) => shell.set({ a })} toggle={() => shell.set({ ca: !sizes.ca })}
        tabs={[{ id: "scene", label: "Scene", icon: "scene" }, { id: "catalogue", label: "Catalogue", icon: "catalogue" }, { id: "shape", label: isDesigner ? "Designer" : "Shape", icon: "shape" }, { id: "hardware", label: "Hardware", icon: "hardware" }, { id: "import", label: "Import", icon: "import" }]}>
        {tabA === "scene" && sceneTab}
        {tabA === "catalogue" && <CataloguePanel apply={(t, p, name, add) => { if (add) addLamp(newLamp(t, nextAt(), p, name)); else { updateActive((l) => ({ ...l, typeId: t, params: p, name, design: undefined }), true); setRefit((n) => n + 1); } }} />}
        {tabA === "shape" && shapeTab}
        {tabA === "hardware" && hardwareTab}
        {tabA === "import" && <SamplePanel file={sampleFile} setFile={setSampleFile} meshStep={meshStep} apply={applySample} setOverlay={setOverlay} />}
      </Panel>

      <main className="view" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (!f) return; if (/\.(lumos|json)$/i.test(f.name)) openFile(f); else { setSampleFile(f); setTabA("import"); } }}>
        <div className="vbar" role="toolbar" aria-label="Viewport">
          <div className="seg" role="group" aria-label="Tool">
            {TOOLS.map(([t, label, icon, k]) => <button key={t} className="icon-btn" aria-pressed={tool === t} title={`${label} (${k})`} aria-label={label} onClick={() => { setTool(t); if (t !== "measure") setMeasure([]); }}><Icon name={icon} /></button>)}
            <button className="icon-btn" aria-pressed={slice.on} title="Slice selected part (S)" aria-label="Slice" onClick={startSlice}><Icon name="slice" /></button>
          </div>
          <select aria-label="View" title="View (numpad 0 / 1 / 3 / 7)" value={view} onChange={(e) => pickView(e.target.value as View)}>
            {VIEWS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <select aria-label="Shading" title="Shading (Z)" value={shading} onChange={(e) => setShading(e.target.value as Shading)}>
            {SHADINGS.map(([s, label]) => <option key={s} value={s}>{label}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Overlays">
            <button className="icon-btn" onClick={frame} title="Frame lamp (F)" aria-label="Frame lamp"><Icon name="fit" /></button>
            <button className="icon-btn" aria-pressed={grid} onClick={() => setGrid(!grid)} title="Grid (Shift+G)" aria-label="Grid"><Icon name="grid" /></button>
            <button className="icon-btn" aria-pressed={section.on} onClick={() => setSection({ ...section, on: !section.on })} title="Section view (Shift+S)" aria-label="Section view"><Icon name="section" /></button>
            <button className="icon-btn bulb" aria-pressed={bulbs} onClick={() => setBulbs(!bulbs)} title="Light bulbs (L)" aria-label="Light bulbs"><Icon name="bulb" /></button>
            <button className="icon-btn" aria-pressed={showOh} onClick={() => setShowOh(!showOh)} title="Overhangs past 45° (Shift+O)" aria-label="Overhangs"><Icon name="overhang" /></button>
            <button className="icon-btn" aria-pressed={showHw} onClick={() => setShowHw(!showHw)} title="Bulb holder and wire (H)" aria-label="Bulb holder and wire"><Icon name="hardware" /></button>
            <button className="icon-btn" aria-pressed={exploded} onClick={() => setExploded(!exploded)} title="Exploded view (E)" aria-label="Exploded view"><Icon name="explode" /></button>
          </div>
          {section.on && (
            <div className="seg fields" role="group" aria-label="Section plane">
              <label title="Section angle"><span>∠</span><input type="number" step={15} value={section.angle} aria-label="Section angle (°)" onChange={(e) => setSection({ ...section, angle: +e.target.value || 0 })} /></label>
              <label title="Section offset (mm)"><span>±</span><input type="number" step={5} value={section.offset} aria-label="Section offset (mm)" onChange={(e) => setSection({ ...section, offset: +e.target.value || 0 })} /></label>
            </div>
          )}
          {allWarnings.length > 0 && <button className="warn-btn" onClick={() => { setTabB("checks"); if (sizes.cb) shell.set({ cb: false }); }} title="Open checks"><Icon name="warn" /> {allWarnings.length}</button>}
        </div>
        <div className="canvas">
          {hasWebGL ? (
            <Viewport lamps={doc.lamps} active={act.id} partsOf={partsOf} shading={shading} grid={grid} theme={theme} cam={prefs.cam} shadeOpacity={prefs.shadeOpacity}
              bulbs={bulbs} bulb={{ d: ctx.holder.dims.bulbD ?? 0, l: ctx.holder.dims.bulbL ?? 0, len: ctx.holder.dims.length ?? 0 }}
              section={section} slice={slice} tool={tool} sel={sel} select={(s, lamp) => { setSel(s); if (lamp) activate(lamp); }} place={place}
              measure={measure} addMeasure={(q) => setMeasure((m) => (m.length >= 2 ? [q] : [...m, q]))} onSliceRange={onSliceRange}
              overhangOf={showOh ? (q) => printOf(q).faces : undefined} view={view} fitKey={`${act.id}|${typeId}|${hw.holderId}|${hw.mount}|${exploded}|${refit}`}
              assemblyOf={assemblyOf} dims={ctx.holder.dims} hardware={showHw} exploded={exploded}
              extras={<>
                {isDesigner && design.find((f) => f.id === selected) && <Ghost f={design.find((f) => f.id === selected)!} ctx={ctx} />}
                {overlay && <SampleGhost mesh={overlay} pose={meshParts.parts.find((p) => p.name === "shade")?.pose ?? {}} />}
              </>} />
          ) : <div className="chip status nogl">3D preview needs WebGL, which this browser has off. Parameters and exports still work.</div>}
          {slice.on && sliceRange && (
            <div className="slicer" role="group" aria-label="Slicer">
              <button className="icon-btn ghost" onClick={() => setSlice({ ...slice, on: false })} title="Close slicer (Esc)" aria-label="Close slicer"><Icon name="close" /></button>
              <small>{layers}</small>
              <input type="range" aria-label="Slice height" min={sliceRange[0]} max={sliceRange[1]} step={LAYER} value={Math.min(slice.z, sliceRange[1])}
                onChange={(e) => setSlice({ ...slice, z: +e.target.value })} />
              <small>0</small>
            </div>
          )}
        </div>
      </main>

      <Panel side="b" portrait={portrait} active={tabB} setActive={setTabB} size={sizes.b} collapsed={sizes.cb}
        resize={(b) => shell.set({ b })} toggle={() => shell.set({ cb: !sizes.cb })}
        tabs={[{ id: "export", label: "Export", icon: "export" }, { id: "colours", label: "Colours", icon: "colours" }, { id: "bom", label: "Parts list", icon: "scene" }, { id: "checks", label: "Checks", icon: "checks", badge: allWarnings.length }]}>
        {tabB === "export" && exportTab}
        {tabB === "colours" && coloursTab}
        {tabB === "bom" && bomTab}
        {tabB === "checks" && checksTab}
      </Panel>

      <footer className="statusbar" role="status">
        <span className={error ? "err" : undefined}>{error ? `Error: ${error.replace(/^Error: /, "")}` : note || status || (mine ? "Ready" : "Building…")}</span>
        <span className="sb-mid">{act.name} · {parts.length} part{parts.length === 1 ? "" : "s"} · {doc.lamps.length} lamp{doc.lamps.length === 1 ? "" : "s"}</span>
        <span className="sb-right">
          {slice.on && sliceRange ? `Z ${Math.min(slice.z, sliceRange[1]).toFixed(1)} mm · layer ${sliceLayer} / ${layers} at ${LAYER} mm`
            : tool === "measure" && dist !== null ? `Distance ${dist.toFixed(1)} mm` : sel ? `Selected ${sel.part}` : ""}
        </span>
      </footer>

      <Dialog title="Camera settings" open={dialog === "camera"} close={() => setDialog("")}>{camDialog}</Dialog>
      <Dialog title="Display settings" open={dialog === "display"} close={() => setDialog("")}>
        <div className="stack">
          {opacityField}
          <label className="field"><span>Shading</span>
            <select value={shading} onChange={(e) => setShading(e.target.value as Shading)}>{SHADINGS.map(([s, label]) => <option key={s} value={s}>{label}</option>)}</select>
          </label>
          <label className="field"><span>Theme</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value as "dark")}><option value="dark">Dark</option><option value="light">Light</option></select>
          </label>
        </div>
      </Dialog>
      <Dialog title="Keyboard shortcuts" open={dialog === "keys"} close={() => setDialog("")}>
        <table className="keys"><tbody>{keyRows.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.keys.map((k) => <kbd key={k}>{k}</kbd>)}</td></tr>)}</tbody></table>
      </Dialog>
      <Dialog title="About Lumos" open={dialog === "about"} close={() => setDialog("")}>
        <p>Lumos makes parametric, 3D-printable lamps as exact CAD (STEP) and print meshes (STL, 3MF). Holder mounts are sized from the hardware you measure.</p>
      </Dialog>
    </div>
  );
}
