import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { BufferAttribute, BufferGeometry } from "three";
import { zipSync } from "fflate";
import { lampById, lampTypes } from "./lamps";
import { defaults, type Params } from "./lamps/types";
import type { BuiltPart } from "./cad/build";
import { to3MF } from "./export/threemf";

const hasWebGL = !!document.createElement("canvas").getContext("webgl2");
const worker = new Worker(new URL("./cad/worker.ts", import.meta.url), { type: "module" });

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

function PartMesh({ part }: { part: BuiltPart }) {
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(part.vertices), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(part.normals), 3));
    g.setIndex(part.triangles);
    return g;
  }, [part]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color="#e8dcc4" roughness={0.6} side={2} />
    </mesh>
  );
}

const size = (p: BuiltPart) => p.bbox[1].map((v, i) => (v - p.bbox[0][i]).toFixed(1)).join(" × ");

export default function App() {
  const [typeId, setTypeId] = useState(lampTypes[0].id);
  const type = lampById(typeId);
  const [params, setParams] = useState<Params>(() => defaults(type));
  const [parts, setParts] = useState<BuiltPart[]>([]);
  const [status, setStatus] = useState("Loading CAD kernel…");
  const reqId = useRef(0);

  useEffect(() => {
    const id = ++reqId.current;
    setStatus("Building…");
    const t = setTimeout(() => worker.postMessage({ id, typeId, params }), 150);
    worker.onmessage = (e) => {
      if (e.data.id !== reqId.current) return; // stale result
      if (e.data.error) return setStatus(`Error: ${e.data.error}`);
      setParts(e.data.parts);
      setStatus("");
    };
    return () => clearTimeout(t);
  }, [typeId, params]);

  const base = `${typeId}`;
  const save = (data: Blob | Uint8Array, name: string) =>
    download(data, name).catch((e) => setStatus(`Download not saved: ${e?.message ?? e?.code ?? e}`));
  const zipAll = () => {
    Promise.all(parts.flatMap((p) => [p.step, p.stl].map((b) => b.arrayBuffer()))).then((bufs) => {
      const files: Record<string, Uint8Array> = { [`${base}.3mf`]: to3MF(parts) };
      parts.forEach((p, i) => {
        files[`${base}-${p.name}.step`] = new Uint8Array(bufs[2 * i]);
        files[`${base}-${p.name}.stl`] = new Uint8Array(bufs[2 * i + 1]);
      });
      save(zipSync(files), `${base}.zip`);
    });
  };

  return (
    <div className="app">
      <aside className="panel">
        <h1>Lumos</h1>
        <label>
          Lamp type
          <select value={typeId} onChange={(e) => { setTypeId(e.target.value); setParams(defaults(lampById(e.target.value))); }}>
            {lampTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        {type.params.map((p) => (
          <label key={p.key}>
            {p.label} ({p.unit})
            <div className="row">
              <input type="range" min={p.min} max={p.max} step={p.step} value={params[p.key]}
                onChange={(e) => setParams({ ...params, [p.key]: +e.target.value })} />
              <input type="number" min={p.min} max={p.max} step={p.step} value={params[p.key]}
                onChange={(e) => setParams({ ...params, [p.key]: Math.min(p.max, Math.max(p.min, +e.target.value)) })} />
            </div>
          </label>
        ))}
      </aside>
      <main className="view">
        {hasWebGL ? (
        <Canvas camera={{ position: [250, -250, 220], up: [0, 0, 1], far: 5000 }}>
          <ambientLight intensity={0.5} />
          <directionalLight position={[200, -300, 400]} intensity={1.5} />
          <gridHelper args={[400, 40]} rotation={[Math.PI / 2, 0, 0]} />
          {parts.map((p) => <PartMesh key={p.name} part={p} />)}
          <OrbitControls makeDefault />
        </Canvas>
        ) : <div className="status" style={{ top: 52 }}>3D preview needs WebGL, which this browser has off. Parameters and exports still work.</div>}
        {status && <div className="status" role="status">{status}</div>}
      </main>
      <aside className="panel">
        <h2>Parts</h2>
        {parts.map((p) => (
          <div key={p.name} className="part">
            <strong>{p.name}</strong>
            <small>{size(p)} mm</small>
            <div className="row">
              <button onClick={() => save(p.step, `${base}-${p.name}.step`)}>STEP</button>
              <button onClick={() => save(p.stl, `${base}-${p.name}.stl`)}>STL</button>
              <button onClick={() => save(to3MF([p]), `${base}-${p.name}.3mf`)}>3MF</button>
            </div>
          </div>
        ))}
        {parts.length > 0 && <button onClick={zipAll}>Download all (.zip)</button>}
      </aside>
    </div>
  );
}
