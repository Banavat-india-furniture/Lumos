import { useEffect, useState } from "react";
import type { Mesh } from "../shapes/shade";
import { analyze, toLampParams, type Axis, type Fit } from "./analyze";
import { isStep, parseMeshFile } from "./parse";

type Preset = { name: string; values: Record<string, number> };
const KEY = "lumos.samples.v1";
const loadPresets = (): Preset[] => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
};

type Props = {
  file: File | null;
  setFile: (f: File | null) => void;
  meshStep: (f: File) => Promise<Mesh>;
  /** Applies shade values to the lamp; returns a note for every value that had to be clamped. */
  apply: (values: Record<string, number>) => string[];
  setOverlay: (m: Mesh | null) => void;
};

export function SamplePanel({ file, setFile, meshStep, apply, setOverlay }: Props) {
  const [raw, setRaw] = useState<Mesh | null>(null);
  const [up, setUp] = useState<Axis>("z");
  const [flip, setFlip] = useState(false);
  const [fit, setFit] = useState<Fit | null>(null);
  const [show, setShow] = useState(true);
  const [msg, setMsg] = useState("");
  const [presets, setPresets] = useState<Preset[]>(loadPresets);
  const [pick, setPick] = useState(0);
  const [name, setName] = useState("");
  useEffect(() => setName(file?.name.replace(/\.\w+$/, "") ?? ""), [file]);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(presets)); } catch { /* storage off */ } }, [presets]);

  useEffect(() => {
    if (!file) return;
    setRaw(null); setFit(null);
    setMsg(isStep(file.name) ? "Reading STEP… shades with many curved ribs can take minutes; an STL export from your CAD loads in seconds." : "Reading sample…");
    file.arrayBuffer()
      .then((buf) => (isStep(file.name) ? meshStep(file) : parseMeshFile(file.name, new Uint8Array(buf))))
      .then((m) => { setRaw(m); setMsg(""); })
      .catch((e) => setMsg(`Error: ${e.message}`));
  }, [file, meshStep]);

  useEffect(() => {
    if (!raw) return;
    setMsg("Measuring…");
    const t = setTimeout(() => { // let the message paint before the synchronous measurement
      try {
        setFit(analyze(raw, up, flip));
        setMsg("");
      } catch (e) {
        setFit(null);
        setMsg(`Error: ${(e as Error).message}`);
      }
    });
    return () => clearTimeout(t);
  }, [raw, up, flip]);
  useEffect(() => setOverlay(fit && show ? fit.mesh : null), [fit, show, setOverlay]);

  const values = fit && toLampParams(fit.params);
  const use = (v: Record<string, number>) => {
    const clamped = apply(v);
    setMsg(clamped.length ? `Applied. Outside Lumos's ranges, so limited: ${clamped.join("; ")}` : "Applied to the lamp.");
  };
  const f = fit?.params;

  return (
    <section className="sample stack">
      <h2>Sample lamp</h2>
      <small>Load a sample shade (STL, 3MF or STEP) or drop it on the 3D view. Lumos measures it and fits the shade settings.</small>
      <label className="file-pick">
        <input type="file" accept=".stl,.3mf,.step,.stp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <span className="btn">Choose file…</span>
        <small>{file ? file.name : "STL, 3MF or STEP"}</small>
      </label>
      {raw && (
        <>
          <label className="dim">
            <span>Up axis in the file</span>
            <select value={up} onChange={(e) => setUp(e.target.value as Axis)}>
              <option value="z">Z</option><option value="y">Y</option><option value="x">X</option>
            </select>
          </label>
          <label className="dim"><span>Upside down (spider end is on top)</span><input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} /></label>
        </>
      )}
      {f && fit && (
        <>
          <table className="sample-fit">
            <tbody>
              <tr><td>Height</td><td>{f.height.toFixed(1)} mm</td></tr>
              <tr><td>Spider-end Ø</td><td>{f.bottomD.toFixed(1)} mm</td></tr>
              <tr><td>Open-end Ø</td><td>{f.topD.toFixed(1)} mm</td></tr>
              <tr><td>Bulge</td><td>{f.bulge.toFixed(1)} mm</td></tr>
              <tr><td>Ribs</td><td>{f.ribs ? `${f.ribs} × ${f.ribDepth.toFixed(2)} mm, twist ${f.twist.toFixed(1)}°` : "none"}</td></tr>
              <tr><td>Print style</td><td>{f.style ? `Walled, ${f.wall.toFixed(2)} mm` : "Vase mode (solid)"}</td></tr>
              <tr><td>Fit error</td><td>{fit.rms.toFixed(2)} mm average, {fit.maxErr.toFixed(2)} mm worst</td></tr>
            </tbody>
          </table>
          {fit.rms > 1 && <small className="warn">The sample does not follow Lumos's shade shape closely (mounts, flanges or a non-round outline count as error). Treat the values as a starting point.</small>}
          <label className="dim"><span>Show sample over the lamp</span><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /></label>
          <div className="row">
            <button onClick={() => use(values!)}>Apply to lamp</button>
          </div>
          <div className="row">
            <input aria-label="Preset name" placeholder="Preset name" value={name} onChange={(e) => setName(e.target.value)} />
            <button disabled={!name.trim()} onClick={() => { const n = name.trim(); setPresets([...presets.filter((p) => p.name !== n), { name: n, values: values! }]); setMsg(`Saved preset "${n}".`); }}>Save as preset</button>
          </div>
        </>
      )}
      {presets.length > 0 && (
        <label>
          <span>Saved sample presets</span>
          <div className="row">
            <select value={Math.min(pick, presets.length - 1)} onChange={(e) => setPick(+e.target.value)}>
              {presets.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
            <button onClick={() => use(presets[Math.min(pick, presets.length - 1)].values)}>Apply</button>
            <button title="Delete preset" onClick={() => { setPresets(presets.filter((_, i) => i !== Math.min(pick, presets.length - 1))); setPick(0); }}>✕</button>
          </div>
        </label>
      )}
      {msg && <small className={msg.startsWith("Error") ? "warn" : ""} role="status">{msg}</small>}
      <small>Mount holes and non-round outlines are not measured: set the holder under Hardware.</small>
    </section>
  );
}
