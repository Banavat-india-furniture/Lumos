import { fitHeight, fitRadius } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { kindLabel, newFeature, PLACE_FIELDS, PRESETS, SIZE_FIELDS, type Design, type Feature } from "./design";

type Props = { design: Design; setDesign: (d: Design) => void; selected: number | null; setSelected: (id: number | null) => void; onReset: () => void };

export function DesignerPanel({ design, setDesign, selected, setSelected, onReset }: Props) {
  const cur = design.find((f) => f.id === selected);
  const parts = [...new Set(design.map((f) => f.part))];
  const update = (f: Feature) => setDesign(design.map((g) => (g.id === f.id ? f : g)));
  const move = (i: number, by: number) => {
    const d = [...design];
    [d[i], d[i + by]] = [d[i + by], d[i]];
    setDesign(d);
  };
  const add = (p: (typeof PRESETS)[number]) => {
    const f = newFeature(p, cur?.part ?? parts[0] ?? "base", cur ? cur.v.z + (cur.v.h ?? cur.v.t ?? 0) : 0);
    const at = cur ? design.indexOf(cur) + 1 : design.length;
    setDesign([...design.slice(0, at), f, ...design.slice(at)]);
    setSelected(f.id);
  };
  const num = (f: Feature, [k, label, min]: [string, string, number]) => (
    <label key={k} className="dim">
      <span>{label}</span>
      <input type="number" step={k === "n" ? 1 : 0.1} min={min} value={f.v[k] ?? 0}
        onChange={(e) => update({ ...f, v: { ...f.v, [k]: e.target.value === "" ? 0 : +e.target.value } })} />
    </label>
  );

  return (
    <>
      <h2>Add shape</h2>
      <div className="tools">{PRESETS.map((p) => <button key={p.label} onClick={() => add(p)}>{p.label}</button>)}</div>
      <h2>Steps <small>(applied top to bottom)</small></h2>
      <ol className="steps">
        {design.map((f, i) => (
          <li key={f.id} className={f.id === selected ? "sel" : ""} onClick={() => setSelected(f.id)}>
            <i>{i + 1}.</i>
            <span className={f.kind === "holder" ? "" : f.op}>{kindLabel(f)}{f.kind !== "holder" && f.op === "cut" ? " − cut" : ""}</span>
            <small>{f.part}</small>
            <button title="Move up" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }}>↑</button>
            <button title="Move down" disabled={i === design.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }}>↓</button>
            <button title="Duplicate" onClick={(e) => { e.stopPropagation(); const c = { ...f, id: Date.now(), v: { ...f.v } }; setDesign([...design.slice(0, i + 1), c, ...design.slice(i + 1)]); setSelected(c.id); }}>⧉</button>
            <button title="Delete" onClick={(e) => { e.stopPropagation(); setDesign(design.filter((g) => g.id !== f.id)); setSelected(null); }}>✕</button>
          </li>
        ))}
      </ol>
      <button onClick={onReset}>Reset to starter design</button>
      {cur && (
        <div className="editor">
          <h2>{kindLabel(cur)}</h2>
          {cur.kind !== "holder" && (
            <label className="dim">
              <span>Operation</span>
              <select value={cur.op} onChange={(e) => update({ ...cur, op: e.target.value as Feature["op"] })}>
                <option value="add">Add material</option>
                <option value="cut">Cut (hole)</option>
              </select>
            </label>
          )}
          <label className="dim">
            <span>Part (each part is a separate file)</span>
            <input list="lumos-parts" value={cur.part} onChange={(e) => update({ ...cur, part: e.target.value })} />
            <datalist id="lumos-parts">{parts.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
          <h3>Size (mm)</h3>
          {SIZE_FIELDS[cur.kind].map((fl) => num(cur, fl))}
          {cur.kind === "holder" && <small>Cuts the hardware fit chosen under Hardware into the part. The plate must already exist at this position; the holder sits on top of it.</small>}
          <h3>Position (bottom centre, mm)</h3>
          {PLACE_FIELDS.map((fl) => num(cur, fl))}
        </div>
      )}
    </>
  );
}

/** Instant outline of the step being edited, drawn while the exact part rebuilds. */
export function Ghost({ f, ctx }: { f: Feature; ctx: FitCtx }) {
  const v = f.v;
  const color = f.kind === "holder" ? "#e0a020" : f.op === "cut" ? "#d03030" : "#3070d0";
  let shape;
  if (f.kind === "box") shape = <mesh position={[0, 0, v.h / 2]}><boxGeometry args={[v.w, v.l, v.h]} />{mat(color)}</mesh>;
  else if (f.kind === "sphere") shape = <mesh position={[0, 0, v.d / 2]}><sphereGeometry args={[v.d / 2, 48, 24]} />{mat(color)}</mesh>;
  else {
    const [r1, r2, h] = f.kind === "holder" ? [fitRadius(ctx), fitRadius(ctx), v.t + fitHeight(ctx)] : [v.d / 2, v.d2 / 2, v.h];
    shape = <mesh position={[0, 0, h / 2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[r2, r1, h, 64]} />{mat(color)}</mesh>;
  }
  const n = Math.max(1, Math.round(v.n || 1));
  const d = Math.PI / 180;
  return (
    <>
      {Array.from({ length: n }, (_, k) => (
        <group key={k} rotation={[0, 0, (2 * Math.PI * k) / n]}>
          <group position={[v.x || 0, v.y || 0, v.z || 0]} rotation={[(v.rx || 0) * d, (v.ry || 0) * d, (v.rz || 0) * d, "ZYX"]}>{shape}</group>
        </group>
      ))}
    </>
  );
}

const mat = (color: string) => <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />;
