import { buildDesign, DEFAULT_DESIGN } from "../designer/design";
import type { LampType } from "./types";

// Free-form modelling: the steps live in App state, not in numeric params.
export const designer: LampType = {
  id: "designer",
  label: "Light Designer",
  params: [],
  build: (_p, ctx, design) => buildDesign(design ?? DEFAULT_DESIGN, ctx),
};
