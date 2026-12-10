// Standard ("nominal") sizes in mm. Real parts vary by supplier: users overwrite these with caliper values in the app.
export type Mount = "shade-ring" | "nipple" | "snap-cup" | "bosses";
export const MOUNT_LABELS: Record<Mount, string> = {
  "shade-ring": "Shade-ring clamp",
  nipple: "Threaded nipple + nut",
  "snap-cup": "Snap / press-fit cup",
  bosses: "Screw bosses",
};

export type Dims = {
  skirt: number; // shade-ring thread Ø (hole the skirt passes through)
  body: number; // holder body Ø (snap cup grips this)
  length: number; // holder body length
  nippleOD: number; // threaded tube outer Ø
  nutAF: number; // nut across flats
  nutT: number; // nut thickness
  cable: number; // wire hole Ø
  boltCircle: number; // screw boss circle Ø (0 = no bosses)
  bossCount: number;
  seat: number; // lamp seat bore Ø, GU10 (0 = none)
  bulbD: number; // bulb glass Ø (0 = no bulb check)
  bulbL: number; // bulb glass length beyond the holder
};

export const DIM_LABELS: Record<keyof Dims, string> = {
  skirt: "Skirt thread Ø",
  body: "Body Ø",
  length: "Body length",
  nippleOD: "Nipple tube Ø",
  nutAF: "Nut across flats",
  nutT: "Nut thickness",
  cable: "Cable hole Ø",
  boltCircle: "Screw circle Ø",
  bossCount: "Screw count",
  seat: "Lamp seat Ø",
  bulbD: "Bulb glass Ø (0 = skip check)",
  bulbL: "Bulb length past the holder",
};

export type Holder = { id: string; label: string; mounts: Mount[]; dims: Dims };

const m10 = { nippleOD: 10, nutAF: 14, nutT: 3 }; // M10×1 lamp tube (EU/India)
const ips = { nippleOD: 10.3, nutAF: 14.3, nutT: 3.2 }; // 1/8 IPS lamp tube (US)
const none = { boltCircle: 0, bossCount: 0, seat: 0 };
const all: Mount[] = ["shade-ring", "nipple", "snap-cup"];

export const HOLDERS: Holder[] = [
  { id: "E27", label: "E27 (Edison)", mounts: all, dims: { skirt: 40, body: 40, length: 60, ...m10, cable: 10, ...none, bulbD: 60, bulbL: 85 } },
  { id: "E14", label: "E14 (small Edison)", mounts: all, dims: { skirt: 28, body: 28, length: 45, ...m10, cable: 10, ...none, bulbD: 35, bulbL: 75 } },
  { id: "B22", label: "B22 (bayonet)", mounts: all, dims: { skirt: 37, body: 36, length: 55, ...m10, cable: 10, ...none, bulbD: 60, bulbL: 85 } },
  { id: "E26", label: "E26 (US Edison)", mounts: all, dims: { skirt: 41, body: 35, length: 60, ...ips, cable: 10.3, ...none, bulbD: 60, bulbL: 85 } },
  { id: "E12", label: "E12 (US candelabra)", mounts: all, dims: { skirt: 24, body: 22, length: 40, ...ips, cable: 10.3, ...none, bulbD: 35, bulbL: 75 } },
  { id: "GU10", label: "GU10 spot", mounts: ["bosses", "snap-cup"], dims: { skirt: 0, body: 50, length: 55, nippleOD: 0, nutAF: 0, nutT: 0, cable: 8, boltCircle: 60, bossCount: 2, seat: 50, bulbD: 0, bulbL: 0 } },
  { id: "LED", label: "LED module (round board)", mounts: ["bosses"], dims: { skirt: 0, body: 50, length: 10, nippleOD: 0, nutAF: 0, nutT: 0, cable: 6, boltCircle: 40, bossCount: 2, seat: 0, bulbD: 0, bulbL: 0 } },
];

/** `bed`: build volume X × Y × Z, mm. Parts taller than Z are cut into sections. */
export type Printer = { id: string; label: string; holeComp: number; interference: number; minWall: number; bed: [number, number, number] };
export const BED: [number, number, number] = [220, 220, 250];

export const PRINTERS: Printer[] = [
  { id: "fdm04", label: "FDM, 0.4 mm nozzle", holeComp: 0.2, interference: 0.2, minWall: 0.8, bed: BED },
  { id: "fdm06", label: "FDM, 0.6–0.8 mm nozzle", holeComp: 0.3, interference: 0.3, minWall: 1.2, bed: BED },
  { id: "resin", label: "Resin / SLA", holeComp: 0.1, interference: 0.1, minWall: 0.6, bed: [190, 120, 200] },
];

export type FitCtx = { holder: Holder; mount: Mount; printer: Printer };
export const defaultCtx = (): FitCtx => ({ holder: HOLDERS[0], mount: HOLDERS[0].mounts[0], printer: PRINTERS[0] });

// Which sizes matter for each mount (shown in the "Measured sizes" panel).
export const MOUNT_DIMS: Record<Mount, (keyof Dims)[]> = {
  "shade-ring": ["skirt", "length", "bulbD", "bulbL"],
  nipple: ["nippleOD", "nutAF", "nutT", "length", "bulbD", "bulbL"],
  "snap-cup": ["body", "length", "cable", "bulbD", "bulbL"],
  bosses: ["boltCircle", "bossCount", "seat", "cable", "bulbD", "bulbL"],
};
