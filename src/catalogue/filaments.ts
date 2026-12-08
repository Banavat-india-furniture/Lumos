// Filament colours from the Lumonex catalogue swatch page (preview only: printed colour varies by batch and light).
export type Filament = { name: string; hex: string; kind: "default" | "petg" | "matte" | "plus" | "silk" | "stone" | "wood" };

export const FILAMENTS: Filament[] = [
  { name: "Preview grey", hex: "#e8dcc4", kind: "default" },
  ...([
    ["Arctic", "#eef2f3"], ["Ice Blue", "#bfe0ea"], ["Blue", "#2f62e0"], ["Pink", "#f2b6d2"], ["Hot Pink", "#ee6ea8"],
    ["Red", "#e0262e"], ["Orange", "#f59a2e"], ["Green", "#5fcf4e"], ["Yellow", "#f2d02a"],
  ] as const).map(([n, hex]) => ({ name: `PETG Translucent · ${n}`, hex, kind: "petg" as const })),
  ...([
    ["Beige", "#dcc6a0"], ["Skin", "#e8c8ae"], ["Moon Gray", "#b5b8bb"], ["Olive", "#6b7a3a"], ["Mint", "#8fdcb6"], ["Ice Blue", "#bcdced"],
    ["Navy", "#1f2b55"], ["Lilac", "#c0a6e6"], ["Sakura", "#f2b2c4"], ["Ruby Red", "#a8182e"], ["Sunshine", "#f4c42a"], ["White", "#f4f4f2"], ["Black", "#202020"],
  ] as const).map(([n, hex]) => ({ name: `PLA Matte · ${n}`, hex, kind: "matte" as const })),
  ...([
    ["Terracotta", "#c8653f"], ["Rust Copper", "#9b4a2b"], ["Teal Blue", "#1e7f86"], ["Apricot", "#f4b98a"], ["Army Green", "#4a5524"],
    ["Ivory", "#f0e9d8"], ["Khaki", "#8a8558"], ["Lagoon", "#2aa8cc"], ["Outrageous Orange", "#fa6a1a"], ["Grass Green", "#3faa48"],
  ] as const).map(([n, hex]) => ({ name: `PLA+ · ${n}`, hex, kind: "plus" as const })),
  { name: "PLA Stone · White", hex: "#e4e4e0", kind: "stone" },
  { name: "PLA Wood · Natural", hex: "#c9a27a", kind: "wood" },
  { name: "PLA Silk · Silver", hex: "#c8ccd0", kind: "silk" },
  { name: "PLA Silk · Antique Gold", hex: "#c09a3a", kind: "silk" },
  { name: "PLA Silk · Copper", hex: "#b56a3e", kind: "silk" },
  { name: "PLA Silk · Black", hex: "#2a2a2a", kind: "silk" },
];

/** Index of a filament by the end of its name ("Matte · Navy" or "Navy" if unique). */
export function filament(name: string): number {
  const i = FILAMENTS.findIndex((f) => f.name.endsWith(name) || f.name === name);
  if (i < 0) throw new Error(`Unknown filament ${name}`);
  return i;
}

/** Three.js material settings for a filament. */
export function look(i: number) {
  const f = FILAMENTS[i] ?? FILAMENTS[0];
  if (f.kind === "petg") return { color: f.hex, roughness: 0.35, metalness: 0, transparent: true, opacity: 0.82, emissive: f.hex, emissiveIntensity: 0.25 };
  if (f.kind === "silk") return { color: f.hex, roughness: 0.3, metalness: 0.65, transparent: false, opacity: 1, emissive: "#000000", emissiveIntensity: 0 };
  return { color: f.hex, roughness: f.kind === "default" ? 0.6 : 0.85, metalness: 0, transparent: false, opacity: 1, emissive: "#000000", emissiveIntensity: 0 };
}
