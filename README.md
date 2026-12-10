# Lumos

Browser-based parametric generator for 3D-printed lamps. It exports STEP (editable CAD), STL and 3MF.
The CAD kernel is OpenCascade (via [replicad](https://replicad.xyz)), which runs in a Web Worker, so no server is needed.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # builds every lamp type at default/min/max params; checks watertight mesh, STEP re-import and 3MF
```

Add a lamp type: create `src/lamps/<type>.ts` exporting a `LampType` (param schema + `build()` returning named parts), then register it in `src/lamps/index.ts`.

Light Designer (`src/designer/`): a design is an ordered list of steps (cylinder/cone/tube, square, sphere, holder mount), each with exact mm sizes, position, tilt, add/cut and copies around Z. Steps are applied top to bottom per part; each part exports as its own file. The design is kept in the browser's localStorage.

Multi-part lamps (`src/shapes/joint.ts`): pieces taller than the printer's max height are split; each piece ends in a sleeve (bore − hole comp/2 − 0.1 mm) that slides into the next. Wall-mounted lamps screw to the junction box (`wallBoxParams`), with countersunk holes. The outdoor wall light adds an O-ring groove in the rim face (~25 % squeeze) and a drain hole at the lowest point.

Sample importer (`src/sample/`): load an STL, 3MF or STEP sample shade. `analyze()` slices it at 120 heights × 360 angles, finds the exact outer and inner radius on each ray, then fits the shade model `r(θ, z)` (`shapes/shade.ts`): end Ø and bulge by least squares, ribs as the strongest angular harmonic, twist from that harmonic's phase drift with height, and wall from the inner surface. It reports the fit error. Fitted values can be applied to any lamp with a shade or saved as presets (localStorage `lumos.samples.v1`).

Perforated shades (`perforatedMesh` in `src/shapes/shade.ts`): holes (round, hex, diamond, oval slot) on a grid or staggered lattice with a bottom-to-top size gradient and solid rims, meshed directly in JS on a shared (θ, z) lattice, so it is watertight and instant. A pattern always prints walled. STEP export stays the exact outer form without holes.

Form tools (`src/shapes/shade.ts`): every shade, and the formed table base, is `r(θ,z) = profile(z)·section(θ) + ribs + relief`.
- Profile: end Ø plus a bulge with position and shape (sine, round, straight → globe, onion, dome, diamond, hourglass with a negative bulge). It adds stacked tiers (bubble, zigzag, saw, step) and a foot, neck and top collar (with flare).
- Section: round or a 3–12-sided polygon, with corner rounding and rotation.
- Ribs: flute, pleat, tooth, groove or scallop, with duty, twist, depth that optionally scales with radius, and an optional height band.
- Relief (embossed, no holes): diamonds, scales, chevron, bands or studs.
- The walled inner surface is an erosion of the outer one, so sharp ledges keep their full wall.
- Warnings flag a bulb closer than 5 mm to the shade, or an opening narrower than the bulb.

Table bases (`src/lamps/tableLamp.ts`):
- **Plain:** exact CAD, as before.
- **Formed:** a decorative mesh shell with a cable notch. An exact CAD mount insert slip-fits its top opening; the holder can be sunk into it.
- **Tripod:** an exact CAD hub with angled sockets, plus printed legs or wooden dowels.

Catalogue (`src/catalogue/`): all 72 Lumonex 2026 designs (LX-01 to LX-72) are presets in S/M/L/XL sizes, with filament preview colours.
- Proportions were matched by eye from the catalogue photos.
- Every value stays editable afterwards.
- Fit-critical diameters (mount opening, hub) never shrink below their M size.

UI (`src/ui/`, `src/style.css`): the 3D view always sits in the middle.
- **Panels.** In landscape there is a design panel on the left (Catalogue, Shape, Hardware, Import) and an output panel on the right (Export, Colours, Checks). In portrait the same panels sit above and below the view.
- **Resizing.** Drag a panel edge, or use the arrow keys on the focused edge. Double-click the edge, or tap the active tab, to collapse a panel to its tabs. Sizes are kept per orientation, and the 3D view always keeps at least 35 %.
- **Theme.** Dark and light themes. The default follows the device; the sun/moon button switches it.
- **Progressive disclosure.** Advanced setting groups start collapsed. A dot marks a group that differs from its defaults. Long option names stay short, with a hint underneath.
- **Audit.** The layout was checked with a Playwright audit at desktop, tablet and phone sizes in both orientations. It checks for clipped text (including dropdown options), overlaps, off-screen controls, and how much of the screen the view gets.
