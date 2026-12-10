import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Bounds, OrbitControls, useBounds } from "@react-three/drei";
import { BufferAttribute, BufferGeometry } from "three";
import { zipSync } from "fflate";
import { lampById, lampTypes } from "./lamps";
import { defaults, type Param, type Params } from "./lamps/types";
import { look } from "./catalogue/filaments";
import { CataloguePanel } from "./catalogue/CataloguePanel";
import type { ExportPart, PreviewPart } from "./cad/build";
import type { Pose, Vec3 } from "./lamps/types";
import { to3MF } from "./export/threemf";
import { DEFAULT_DESIGN, type Design } from "./designer/design";
import { DesignerPanel, Ghost } from "./designer/DesignerPanel";
import { SamplePanel } from "./sample/SamplePanel";
import { Panel, usePanelSizes } from "./ui/Shell";
import { Icon } from "./ui/icons";
import { ViewToolbar, WarnChip, type View } from "./ui/ViewToolbar";
import { FILAMENTS } from "./catalogue/filaments";
import type { Mesh } from "./shapes/shade";
import { DIM_LABELS, HOLDERS, MOUNT_DIMS, MOUNT_LABELS, PRINTERS, type Dims, type FitCtx, type Mount } from "./hardware/library";

type HwState = { holderId: string; mount: Mount; printerId: string; holeComp: number; overrides: Record<string, Partial<Dims>> };
const HW_KEY = "lumos.hw.v1";
const hwDefault: HwState = { holderId: HOLDERS[0].id, mount: HOLDERS[0].mounts[0], printerId: PRINTERS[0].id, holeComp: PRINTERS[0].holeComp, overrides: {} };
function loadHw(): HwState {
  try {
    const s = { ...hwDefault, ...JSON.parse(localStorage.getItem(HW_KEY) ?? "{}") };
    const h = HOLDERS.find((x) => x.id === s.holderId);
    return h && h.mounts.includes(s.mount) && PRINTERS.some((p) => p.id === s.printerId) ? s : hwDefault;
  } catch {
    return hwDefault;
  }
}

const DESIGN_KEY = "lumos.design.v1";
function loadDesign(): Design {
  try {
    const d = JSON.parse(localStorage.getItem(DESIGN_KEY) ?? "null");
    return Array.isArray(d) ? d : DEFAULT_DESIGN;
  } catch {
    return DEFAULT_DESIGN;
  }
}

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

type Shown = PreviewPart & { scale: Vec3 };

function PartMesh({ part, colour }: { part: Shown; colour: number }) {
  const m = look(colour);
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(part.vertices), 3));
    g.setIndex(part.triangles);
    if (part.normals) g.setAttribute("normal", new BufferAttribute(new Float32Array(part.normals), 3));
    else g.computeVertexNormals();
    return g;
  }, [part.vertices, part.triangles, part.normals]);
  useEffect(() => () => geo.dispose(), [geo]);
  const pose: Pose = part.pose ?? {};
  return (
    <group position={pose.at ?? [0, 0, 0]} rotation={(pose.rot ? pose.rot.map((d) => (d * Math.PI) / 180) : [pose.flip ? Math.PI : 0, 0, 0]) as Vec3}>
      <mesh geometry={geo} scale={part.scale}>
        <meshStandardMaterial key={m.transparent ? "t" : "o"} {...m} depthWrite={!m.transparent} side={2} />
      </mesh>
    </group>
  );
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
      <mesh geometry={geo}><meshBasicMaterial color="#3070d0" transparent opacity={0.3} depthWrite={false} side={2} /></mesh>
    </group>
  );
}

function bboxOf(v: number[]): [number[], number[]] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) { const a = i % 3; if (v[i] < lo[a]) lo[a] = v[i]; if (v[i] > hi[a]) hi[a] = v[i]; }
  return [lo, hi];
}

// Re-frame the camera when the lamp type, mount or chosen view changes, not on every slider tick (that would fight the user's orbit).
function FitView({ fitKey, count, view }: { fitKey: string; count: number; view: View }) {
  const bounds = useBounds();
  useEffect(() => {
    if (!count) return; // count: exact parts arrive after the instant mesh ones
    // Fixed directions: fit() keeps the old view direction, which looks straight down on tall lamps.
    const { center: c, distance: d } = bounds.refresh().getSize();
    const dir = view === "front" ? [0, -1, 0] : view === "top" ? [0, -0.01, 1] : [1, -1, 0.8];
    const k = d / Math.hypot(dir[0], dir[1], dir[2]);
    bounds.to({ position: [c.x + k * dir[0], c.y + k * dir[1], c.z + k * dir[2]], target: [c.x, c.y, c.z] });
  }, [fitKey, count, view, bounds]);
  return null;
}

const THEME_KEY = "lumos.theme.v1";
const COLOUR_GROUP = "Filament colours (preview)";
const ADVANCED = /tiers|section|relief|pattern/;
const KINDS: [string, string][] = [["default", "Preview"], ["petg", "PETG Translucent"], ["matte", "PLA Matte"], ["plus", "PLA+"], ["stone", "PLA Stone"], ["wood", "PLA Wood"], ["silk", "PLA Silk"]];

/** Filament swatches grouped by material; the chosen name is always written out. */
function ColourPicker({ label, value, set }: { label: string; value: number; set: (i: number) => void }) {
  return (
    <fieldset className="colours">
      <legend>{label}: <strong>{FILAMENTS[value]?.name}</strong></legend>
      {KINDS.map(([k, name]) => (
        <div key={k} className="swatch-group">
          <small>{name}</small>
          <div className="swatches">
            {FILAMENTS.map((f, i) => f.kind === k && (
              <button key={f.name} className="swatch" style={{ background: f.hex }} aria-pressed={i === value} title={f.name} aria-label={f.name} onClick={() => set(i)} />
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

const size = (p: Shown) => p.bbox[1].map((v, i) => ((v - p.bbox[0][i]) * p.scale[i]).toFixed(1)).join(" × ");

/** Consecutive params with the same group, in order. */
function groupsOf(ps: Param[]): [string, Param[]][] {
  const out: [string, Param[]][] = [];
  for (const p of ps) { const g = p.group ?? ""; if (out.length && out[out.length - 1][0] === g) out[out.length - 1][1].push(p); else out.push([g, [p]]); }
  return out;
}

export default function App() {
  const [typeId, setTypeId] = useState(lampTypes[0].id);
  const type = lampById(typeId);
  const [params, setParams] = useState<Params>(() => defaults(type));
  const [exact, setExact] = useState<{ job: Job; parts: PreviewPart[] } | null>(null);
  const [status, setStatus] = useState("Loading CAD kernel…");
  const busy = useRef(false);
  const pending = useRef<Job | null>(null);
  const [hw, setHw] = useState<HwState>(loadHw);
  const [design, setDesign] = useState<Design>(loadDesign);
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
    setTypeId(t.id);
    setParams(next);
    return clamped;
  };
  useEffect(() => { try { localStorage.setItem(DESIGN_KEY, JSON.stringify(design)); } catch { /* storage off */ } }, [design]);
  const isDesigner = typeId === "designer";
  useEffect(() => { try { localStorage.setItem(HW_KEY, JSON.stringify(hw)); } catch { /* storage off: settings last this visit only */ } }, [hw]);
  const holder = HOLDERS.find((h) => h.id === hw.holderId)!;
  const ctx = useMemo<FitCtx>(() => ({
    holder: { ...holder, dims: { ...holder.dims, ...hw.overrides[holder.id] } },
    mount: hw.mount,
    printer: { ...PRINTERS.find((p) => p.id === hw.printerId)!, holeComp: hw.holeComp },
  }), [hw, holder]);
  const setDim = (k: keyof Dims, v: number) =>
    setHw({ ...hw, overrides: { ...hw.overrides, [holder.id]: { ...hw.overrides[holder.id], [k]: v } } });

  // At most one preview build in flight; while it runs only the newest slider value is kept, so nothing queues up.
  const runPreview = (job: Job) => {
    if (busy.current) { pending.current = job; return; }
    busy.current = true;
    call<PreviewPart[]>("preview", job)
      .then((p) => { setExact({ job, parts: p }); setStatus(""); }) // show every finished step: it is newer than what is on screen
      .catch((e) => { if (!pending.current) { setExact(null); setStatus(`Error: ${e.message}`); } }) // never leave stale parts exportable
      .finally(() => {
        busy.current = false;
        const next = pending.current;
        pending.current = null;
        if (next) runPreview(next);
      });
  };
  const job: Job = useMemo(() => ({ typeId, params, ctx, design: isDesigner ? design : undefined }), [typeId, params, ctx, isDesigner, design]);
  useEffect(() => runPreview(job), [job]);

  // Decorative parts are plain JS meshes: rebuilt synchronously on every tick, so they never lag.
  const meshParts = useMemo(() => {
    try {
      return { parts: (type.meshParts?.(params, ctx) ?? []).map((m) => ({ name: m.name, pose: m.pose, vertices: m.mesh.vertices, triangles: m.mesh.triangles, bbox: bboxOf(m.mesh.vertices) })), error: "" };
    } catch (e) {
      return { parts: [], error: (e as Error).message };
    }
  }, [type, params, ctx]);

  // Exact parts lag the slider by one kernel build; until it lands, stretch the last mesh by the estimated size change.
  const stretch = (name: string): Vec3 => {
    if (!exact || exact.job.typeId !== typeId || !type.size) return [1, 1, 1];
    try {
      const [a, b] = [type.size(exact.job.params, exact.job.ctx)[name], type.size(params, ctx)[name]];
      return a && b ? (a.map((v, i) => (v > 0 && b[i] > 0 ? b[i] / v : 1)) as Vec3) : [1, 1, 1];
    } catch {
      return [1, 1, 1];
    }
  };
  // A part the new values no longer make (base style switched) disappears now, not when the rebuild lands.
  const current = (name: string) => {
    try { return !type.size || !exact || !(name in type.size(exact.job.params, exact.job.ctx)) || name in type.size(params, ctx); } catch { return true; }
  };
  const warnings = useMemo(() => { try { return type.warn?.(params, ctx) ?? []; } catch { return []; } }, [type, params, ctx]);
  const error = meshParts.error || (status.startsWith("Error") ? status : "");
  const parts: Shown[] = error ? [] : [
    ...(exact && exact.job.typeId === typeId ? exact.parts : []).filter((p) => current(p.name)).map((p) => ({ ...p, scale: stretch(p.name) })),
    ...meshParts.parts.map((p) => ({ ...p, scale: [1, 1, 1] as Vec3 })),
  ];

  const base = `${typeId}-${hw.holderId}-${hw.mount}`;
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
  const zipAll = () =>
    withFiles(async (ex) => {
      const files: Record<string, Uint8Array> = { [`${base}.3mf`]: to3MF(ex) };
      for (const p of ex) {
        files[`${base}-${p.name}.step`] = new Uint8Array(await p.step.arrayBuffer());
        files[`${base}-${p.name}.stl`] = new Uint8Array(await p.stl.arrayBuffer());
      }
      save(zipSync(files), `${base}.zip`);
    });

  const shell = usePanelSizes();
  const [tabA, setTabA] = useState("shape");
  const [tabB, setTabB] = useState("export");
  const [view, setView] = useState<View>("iso");
  const [grid, setGrid] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem(THEME_KEY) as "dark" | "light" | null) ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage off */ } }, [theme]);
  const shown = type.params.filter((p) => (!p.show || p.show(params)) && p.group !== COLOUR_GROUP);
  const hasColours = type.params.some((p) => p.key === "shadeColour");
  const nominal = MOUNT_DIMS[hw.mount].filter((k) => ctx.holder.dims[k] === holder.dims[k]).length;
  const changeType = (id: string) => { setTypeId(id); setParams(defaults(lampById(id))); };

  const param = (p: Param) => (
    <div key={p.key} className="param">
      {p.options ? (
        <label>
          <span>{p.label}</span>
          <select value={params[p.key] ?? p.default} onChange={(e) => setParams({ ...params, [p.key]: +e.target.value })}>
            {p.options.map((o, v) => <option key={o} value={v}>{o}</option>)}
          </select>
          {p.hints && <small className="muted">{p.hints[params[p.key] ?? p.default]}</small>}
        </label>
      ) : (
        <label>
          <span>{p.label}{p.unit ? ` (${p.unit})` : ""}</span>
          <div className="row">
            <input type="range" min={p.min} max={p.max} step={p.step} value={params[p.key] ?? p.default} aria-label={p.label}
              onChange={(e) => setParams({ ...params, [p.key]: +e.target.value })} />
            <input type="number" min={p.min} max={p.max} step={p.step} value={params[p.key] ?? p.default} aria-label={`${p.label} value`}
              onChange={(e) => setParams({ ...params, [p.key]: Math.min(p.max, Math.max(p.min, +e.target.value)) })} />
          </div>
        </label>
      )}
    </div>
  );

  const shapeTab = (
    <>
      {isDesigner && <DesignerPanel design={design} setDesign={setDesign} selected={selected} setSelected={setSelected} onReset={() => { setDesign(DEFAULT_DESIGN); setSelected(null); }} />}
      {groupsOf(shown).map(([g, ps]) => {
        if (!g) return <div key="_" className="stack">{ps.map(param)}</div>;
        const open = openGroups[g] ?? !ADVANCED.test(g);
        const changed = ps.some((p) => (params[p.key] ?? p.default) !== p.default);
        return (
          <details key={g} className="group" open={open} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== open) setOpenGroups({ ...openGroups, [g]: o }); }}>
            <summary>
              <span className="g-title">{g}</span>
              {changed && <span className="dot" title="Changed from the default" aria-label="changed" />}
              <small>{ps.length} {ps.length === 1 ? "setting" : "settings"}</small>
            </summary>
            <div className="stack">{ps.map(param)}</div>
          </details>
        );
      })}
    </>
  );

  const hardwareTab = (
    <>
      <label>
        <span>Lamp holder</span>
        <select value={hw.holderId} onChange={(e) => { const h = HOLDERS.find((x) => x.id === e.target.value)!; setHw({ ...hw, holderId: h.id, mount: h.mounts.includes(hw.mount) ? hw.mount : h.mounts[0] }); }}>
          {HOLDERS.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
        </select>
      </label>
      <label>
        <span>Mounting</span>
        <select value={hw.mount} onChange={(e) => setHw({ ...hw, mount: e.target.value as Mount })}>
          {holder.mounts.map((m) => <option key={m} value={m}>{MOUNT_LABELS[m]}</option>)}
        </select>
      </label>
      <details className="group">
        <summary><span className="g-title">Measured sizes (mm)</span>{nominal > 0 && <small className="note">{nominal} nominal · measure yours</small>}</summary>
        <div className="stack">
          {MOUNT_DIMS[hw.mount].map((k) => (
            <label key={k} className="dim">
              <span>{DIM_LABELS[k]} {ctx.holder.dims[k] === holder.dims[k] && <em>nominal, measure yours</em>}</span>
              <input type="number" min={0} step={k === "bossCount" ? 1 : 0.05} value={ctx.holder.dims[k]}
                onChange={(e) => setDim(k, Math.max(0, +e.target.value))} />
            </label>
          ))}
          <button onClick={() => setHw({ ...hw, overrides: { ...hw.overrides, [holder.id]: {} } })}>Reset to standard</button>
        </div>
      </details>
      <details className="group">
        <summary><span className="g-title">Printer</span><small>{PRINTERS.find((p) => p.id === hw.printerId)!.label}</small></summary>
        <div className="stack">
          <label>
            <span>Printer type</span>
            <select value={hw.printerId} onChange={(e) => setHw({ ...hw, printerId: e.target.value, holeComp: PRINTERS.find((p) => p.id === e.target.value)!.holeComp })}>
              {PRINTERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="dim">
            <span>Hole compensation (added to every hole Ø, mm)</span>
            <input type="number" min={0} max={2} step={0.05} value={hw.holeComp} onChange={(e) => setHw({ ...hw, holeComp: Math.min(2, Math.max(0, +e.target.value)) })} />
          </label>
        </div>
      </details>
    </>
  );

  const exportTab = (
    <>
      {parts.length === 0 && <p className="muted">{error ? "Fix the error to export." : "Building parts…"}</p>}
      {parts.map((p) => (
        <div key={p.name} className="part">
          <div className="part-head"><strong>{p.name}</strong><small>{size(p)} mm</small></div>
          {p.name === "shade" && params.pattern > 0 && <small className="muted">STEP is the outer form without holes; print from STL/3MF.</small>}
          <div className="formats" role="group" aria-label={`Download ${p.name}`}>
            {(["step", "stl", "3mf"] as const).map((f) => <button key={f} onClick={() => savePart(p.name, f)}>{f.toUpperCase()}</button>)}
          </div>
        </div>
      ))}
      {parts.length > 0 && <button className="primary wide" onClick={zipAll}><Icon name="zip" size={18} /> Download all (.zip)</button>}
    </>
  );

  const coloursTab = hasColours ? (
    <>
      <ColourPicker label="Shade" value={params.shadeColour ?? 0} set={(i) => setParams({ ...params, shadeColour: i })} />
      <ColourPicker label="Base & other parts" value={params.baseColour ?? 0} set={(i) => setParams({ ...params, baseColour: i })} />
      <small className="muted">Preview only: printed colour varies by batch and light.</small>
    </>
  ) : <p className="muted">Colours apply to lamps with a shade.</p>;

  const checksTab = (
    <>
      {warnings.length ? <ul className="checks">{warnings.map((w) => <li key={w}><Icon name="warn" size={18} /><span>{w}</span></li>)}</ul>
        : <p className="ok"><Icon name="checks" size={18} /> No fit or clearance issues found.</p>}
      {nominal > 0 && <p className="muted">{nominal} holder size{nominal > 1 ? "s are" : " is"} still nominal. Measure your part with calipers under Hardware → Measured sizes.</p>}
    </>
  );

  const header = (
    <header className="brand">
      <span className="logo" aria-hidden="true"><Icon name="logo" /></span>
      <h1>Lumos</h1>
      <label className="type-pick">
        <span className="sr">Lamp type</span>
        <select value={typeId} onChange={(e) => changeType(e.target.value)} title="Lamp type">
          {lampTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </label>
      <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
        <Icon name={theme === "dark" ? "sun" : "moon"} />
      </button>
    </header>
  );

  const { sizes, portrait } = shell;
  const gridColours = theme === "dark" ? ["#4a505a", "#2c3038"] : ["#b9b2a6", "#ddd7cc"];
  return (
    <div className="app" style={{ ["--a" as string]: sizes.ca ? "auto" : `${sizes.a}px`, ["--b" as string]: sizes.cb ? "auto" : `${sizes.b}px` }}>
      <Panel side="a" portrait={portrait} header={header} active={tabA} setActive={setTabA} size={sizes.a} collapsed={sizes.ca}
        resize={(a) => shell.set({ a })} toggle={() => shell.set({ ca: !sizes.ca })}
        tabs={[{ id: "catalogue", label: "Catalogue", icon: "catalogue" }, { id: "shape", label: isDesigner ? "Designer" : "Shape", icon: "shape" }, { id: "hardware", label: "Hardware", icon: "hardware" }, { id: "import", label: "Import", icon: "import" }]}>
        {tabA === "catalogue" && <CataloguePanel apply={(t, p) => { setTypeId(t); setParams(p); setRefit((n) => n + 1); }} />}
        {tabA === "shape" && shapeTab}
        {tabA === "hardware" && hardwareTab}
        {tabA === "import" && <SamplePanel file={sampleFile} setFile={setSampleFile} meshStep={meshStep} apply={applySample} setOverlay={setOverlay} />}
      </Panel>
      <main className="view" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { setSampleFile(f); setTabA("import"); } }}>
        {hasWebGL ? (
        <Canvas camera={{ position: [250, -250, 220], up: [0, 0, 1], far: 5000 }} gl={{ alpha: true }}>
          <ambientLight intensity={0.5} />
          <directionalLight position={[200, -300, 400]} intensity={1.5} />
          {grid && <gridHelper key={theme} args={[400, 40, gridColours[0], gridColours[1]]} rotation={[Math.PI / 2, 0, 0]} />}
          <Bounds margin={1.4} maxDuration={0.3}>{parts.map((p) => <PartMesh key={p.name} part={p} colour={(p.name === "shade" ? params.shadeColour : params.baseColour) ?? 0} />)}<FitView fitKey={`${typeId}|${hw.holderId}|${hw.mount}|${refit}`} count={parts.length} view={view} /></Bounds>
          {isDesigner && design.find((f) => f.id === selected) && <Ghost f={design.find((f) => f.id === selected)!} ctx={ctx} />}
          {overlay && <SampleGhost mesh={overlay} pose={meshParts.parts.find((p) => p.name === "shade")?.pose ?? {}} />}
          <OrbitControls makeDefault />
        </Canvas>
        ) : <div className="chip status nogl">3D preview needs WebGL, which this browser has off. Parameters and exports still work.</div>}
        {(error || status) && <div className="chip status" role="status">{error ? `Error: ${error.replace(/^Error: /, "")}` : status}</div>}
        <WarnChip warnings={warnings} />
        {hasWebGL && <ViewToolbar view={view} setView={(v) => { setView(v); setRefit(refit + 1); }} refit={() => setRefit(refit + 1)} grid={grid} setGrid={setGrid} canExport={parts.length > 0} exportAll={zipAll} />}
      </main>
      <Panel side="b" portrait={portrait} active={tabB} setActive={setTabB} size={sizes.b} collapsed={sizes.cb}
        resize={(b) => shell.set({ b })} toggle={() => shell.set({ cb: !sizes.cb })}
        tabs={[{ id: "export", label: "Export", icon: "export" }, { id: "colours", label: "Colours", icon: "colours" }, { id: "checks", label: "Checks", icon: "checks", badge: warnings.length }]}>
        {tabB === "export" && exportTab}
        {tabB === "colours" && coloursTab}
        {tabB === "checks" && checksTab}
      </Panel>
    </div>
  );
}
