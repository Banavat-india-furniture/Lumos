import { describe, expect, it } from "vitest";
import { cleanParams, hwDefault, loadProject, MAX_LAMPS, newDoc, newLamp, push, redo, saveProject, undo, validHw } from "./doc";
import { lampById } from "../lamps";
import { MAX_MM } from "../lamps/types";

describe("history", () => {
  it("pushes, merges drags, undoes and redoes", () => {
    let h = { past: [] as number[], now: 0, future: [] as number[] };
    h = push(h, 1, false);
    h = push(h, 2, true); // same drag
    h = push(h, 3, false);
    expect(h.past).toEqual([0, 2]); // 1 → 2 was one drag
    h = undo(h);
    expect(h.now).toBe(2);
    h = undo(h);
    expect(h.now).toBe(0);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.now).toBe(2);
    h = push(h, 9, false); // a new change drops the redo branch
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });
  it("caps the past at 100 steps", () => {
    let h = { past: [] as number[], now: 0, future: [] as number[] };
    for (let i = 1; i <= 150; i++) h = push(h, i, false);
    expect(h.past.length).toBe(100);
  });
});

describe("project files", () => {
  it("round-trips", () => {
    const d = newDoc();
    d.lamps.push({ ...newLamp("hanging-lamp", [300, 20]), rotZ: 30, name: "Over the table" });
    const hw = { ...hwDefault, holeComp: 0.3 };
    const back = loadProject(saveProject(d, hw));
    expect(back.doc).toEqual(JSON.parse(JSON.stringify(d)));
    expect(back.hw).toEqual(hw);
  });
  it("rejects files that aren't projects", () => {
    expect(() => loadProject("hello")).toThrow(/not JSON/);
    expect(() => loadProject('{"format":"x"}')).toThrow(/Not a Lumos/);
    expect(() => loadProject('{"format":"lumos","version":2}')).toThrow(/version 2/);
    expect(() => loadProject("x".repeat(2_000_001))).toThrow(/2 MB/);
    const many = { format: "lumos", version: 1, doc: { lamps: Array.from({ length: MAX_LAMPS + 1 }, () => newLamp("table-lamp")) } };
    expect(() => loadProject(JSON.stringify(many))).toThrow(/limit/);
    expect(() => loadProject(JSON.stringify({ format: "lumos", version: 1, doc: { lamps: [{ typeId: "rocket" }] } }))).toThrow(/no lamps/);
  });
  it("drops unknown types and clamps values", () => {
    const t = lampById("table-lamp");
    const f = { format: "lumos", version: 1, doc: { lamps: [{ typeId: "rocket" }, { typeId: "table-lamp", params: { shadeH: 1e9, shadeStyle: 0.7, junk: 5, ribs: "x" }, at: [1e9, "a"], name: 3 }] }, hw: { holderId: "nope" } };
    const { doc, hw } = loadProject(JSON.stringify(f));
    expect(doc.lamps.length).toBe(1);
    const p = doc.lamps[0].params;
    expect(p.shadeH).toBe(MAX_MM); // lengths are not capped at the slider end
    expect(p.shadeStyle).toBe(1);
    expect(p.junk).toBeUndefined();
    expect(p.ribs).toBe(t.params.find((q) => q.key === "ribs")!.default);
    expect(doc.lamps[0].at).toEqual([10000, 0]);
    expect(doc.lamps[0].name).toBe(t.label);
    expect(hw).toEqual(hwDefault);
    expect(validHw({ ...hwDefault, holeComp: 99 }).holeComp).toBe(2);
  });
  it("fills missing params with defaults", () => {
    expect(cleanParams("table-lamp", undefined)).toEqual(Object.fromEntries(lampById("table-lamp").params.map((p) => [p.key, p.default])));
  });
});
