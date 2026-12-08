import { useState } from "react";
import { DESIGNS, FAMILIES, SIZES, designParams, type Size } from "./lumonex";
import type { Params } from "../lamps/types";

/** Lumonex catalogue: pick a design and a size; it loads as ordinary, editable sliders. */
export function CataloguePanel({ apply }: { apply: (typeId: string, params: Params) => void }) {
  const [code, setCode] = useState(DESIGNS[0].code);
  const [size, setSize] = useState<Size>("M");
  const d = DESIGNS.find((x) => x.code === code)!;
  const load = (c: string, s: Size) => {
    const x = DESIGNS.find((y) => y.code === c)!, sz = x.heights[s] ? s : "M";
    setCode(c);
    setSize(sz);
    const { typeId, params } = designParams(x, sz);
    apply(typeId, params);
  };
  return (
    <details className="group catalogue" open>
      <summary><h2>Lumonex catalogue</h2></summary>
      <label>
        Design
        <select value={code} onChange={(e) => load(e.target.value, size)}>
          {FAMILIES.map((f) => (
            <optgroup key={f} label={f}>
              {DESIGNS.filter((x) => x.family === f).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="sizes" role="group" aria-label="Size">
        {SIZES.map((s) => (
          <button key={s} disabled={!d.heights[s]} aria-pressed={s === size} onClick={() => load(code, s)}>
            {s}{d.heights[s] ? ` ${d.heights[s]}` : ""}
          </button>
        ))}
      </div>
      <small>{d.kind} · {d.colours.join(" / ")}. Proportions are matched to the catalogue photo; measure and adjust with the sliders below.</small>
      <button onClick={() => load(code, size)}>Load {d.name} ({size})</button>
    </details>
  );
}
