import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { setOC } from "replicad";
import { buildShapes, exportFiles, exportMeshParts, preview } from "./build";
import type { FitCtx } from "../hardware/library";
import type { Part } from "../lamps/types";

type Req = { id: number; kind: "preview" | "export"; typeId: string; params: Record<string, number>; ctx: FitCtx };

const ready = opencascade({ locateFile: () => wasmUrl }).then((oc) => setOC(oc as never));
let cache: { key: string; parts: Part[] } | null = null; // last built shapes: export reuses them

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, kind, typeId, params, ctx } = e.data;
  try {
    await ready;
    const key = JSON.stringify([typeId, params, ctx]);
    if (cache?.key !== key) cache = { key, parts: buildShapes(typeId, params, ctx) };
    self.postMessage({ id, result: kind === "preview" ? preview(cache.parts) : [...exportFiles(cache.parts), ...exportMeshParts(typeId, params, ctx)] });
  } catch (err) {
    self.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
