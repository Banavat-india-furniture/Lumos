import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { setOC } from "replicad";
import { buildLamp } from "./build";

const ready = opencascade({ locateFile: () => wasmUrl }).then((oc) => setOC(oc as never));

self.onmessage = async (e: MessageEvent<{ id: number; typeId: string; params: Record<string, number> }>) => {
  const { id, typeId, params } = e.data;
  try {
    await ready;
    self.postMessage({ id, parts: buildLamp(typeId, params) });
  } catch (err) {
    self.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
