import { useState } from "react";
import { DESIGNS, FAMILIES, SIZES, designParams, type Size } from "./lumonex";
import type { Params } from "../lamps/types";

/** Lumonex catalogue: pick a design and a size; it loads as ordinary, editable sliders. */
export function CataloguePanel({ apply }: { apply: (typeId: string, params: Params, name: string, add: boolean) => void }) {
  const [code, setCode] = useState(DESIGNS[0].code);
  const [size, setSize] = useState<Size>("M");
  const d = DESIGNS.find((x) => x.code === code)!;
  const load = (c: string, s: Size, add = false) => {
    const x = DESIGNS.find((y) => y.code === c)!, sz = x.heights[s] ? s : "M";
    setCode(c);
    setSize(sz);
    const { typeId, params } = designParams(x, sz);
    apply(typeId, params, `${x.code} ${x.name}`, add);
  };
  return (
    <section className="catalogue stack">
      <label>
        <span>Design</span>
        <select value={code} onChange={(e) => load(e.target.value, size)}>
          {FAMILIES.map((f) => (
            <optgroup key={f} label={f}>
              {DESIGNS.filter((x) => x.family === f).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        <span>Size</span>
        <select value={size} onChange={(e) => load(code, e.target.value as Size)}>
          {SIZES.map((s) => <option key={s} value={s} disabled={!d.heights[s]}>{s}{d.heights[s] ? ` · ${d.heights[s]} mm tall` : " · not made"}</option>)}
        </select>
      </label>
      <div className="row two">
        <button className="primary" onClick={() => load(code, size)} title="Replace the active lamp with this design">Load</button>
        <button onClick={() => load(code, size, true)} title="Add this design to the scene as a new lamp">Add to scene</button>
      </div>
      <details className="group">
        <summary><span className="g-title">Details</span><small>{d.kind}</small></summary>
        <small className="muted">{d.kind} · {d.colours.join(" / ")}. Proportions are matched to the catalogue photo; measure yours and adjust under Shape.</small>
      </details>
    </section>
  );
}
