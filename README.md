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
- **Tripod:** an exact CAD hub with angled through-sockets (leg tops finish flush with the hub top), plus printed legs or wooden dowels.

Shade mounts and printing (`src/lamps/common.ts`, `src/shapes/shade.ts`, `src/cad/printability.ts`):
- **The shade prints as an open shell.** Its wall (Shade → Wall) is set in Lumos, in both vase mode and walled mode. Neither end is capped, so nothing prints over the mount.
- **Connection** (Shade mount) is one of four:
  - **Spider** with 2–8 arms (thickness editable). It is part of the shade, not a separate print: the rim fuses to the wall and the hub and arms print flat on the bed as the shade's first layers. The holder's shade ring clamps the hub.
  - **Holder floor.** The shade's own floor has the holder hole, and the holder's shade ring clamps it.
  - **Ring with posts.** A washer with 2–8 posts that locate the floor's hole.
  - **Cup.** The shade's spider end sits in a cup on the holder.
- **Any size.** Lengths can be typed past the slider's end, up to 10 m.
  - Shades taller than the printer's build volume (Hardware → Printer) are cut into sections. A coupler sleeve joins each pair of sections.
  - Floor-lamp stems and totem columns are cut to the same height.
- **Every lamp prints without support** in the orientation it is exported in (a test checks each lamp type on every holder and mount):
  - hollow bases and risers have a ~40° cone under the holder plate instead of a flat ceiling;
  - horizontal holes (cable exits, cover screws, the sconce arm socket) are teardrops; screw pilots end in a point;
  - joint sleeves sit on a cone shelf inside the tube below them;
  - the floor-lamp base prints upside down (top face on the bed) with a socket for the first stem piece;
  - the wall sconce prints as a flat bracket (plate and arm) plus an upright riser that slides onto the arm;
  - the wall light's dome cover turns into a 45° cone near its front and ends in a flat disc on the bed;
  - the canopy's nut pocket faces into the canopy.
- **Checks** warn, and never block export:
  - faces past 45° (also shown red in the view; toggle with `Shift+O`). Flat ceilings up to 10 mm across count as bridges, and specks under 10 mm² are ignored;
  - walls under 0.6 mm;
  - parts bigger than the build volume.
- **Assembly in the view.** The bulb holder shows in transparent yellow, built from the measured holder sizes, and the wire in transparent green, along its route through the lamp. Neither is printed or exported. Toggle both with `H`.
- **Exploded view** (`E`, or the header button). Parts, holder and wire spread apart in stacking order: up for standing and hanging lamps, out from the wall for the wall light. Sliders, selection, section, slicer and export keep working while it is on.
- **Parts list** (Output panel). Each printed part with its size and approximate PLA weight (printed solid), and the bought parts: holder, bulb, cable length (its path through the lamp plus the plug cord or box slack), plug and switch, screws and a terminal block.
- **Compact pendant.** The hanging lamp's canopy is drawn just above the holder, so canopy and shade stay in view together. "Cable drop" is still the length of cable to cut.

: all 72 Lumonex 2026 designs (LX-01 to LX-72) are presets in S/M/L/XL sizes, with filament preview colours.
- Proportions were matched by eye from the catalogue photos.
- Every value stays editable afterwards.
- Fit-critical diameters (mount opening, hub) never shrink below their M size.

UI (`src/ui/`, `src/scene/`, `src/style.css`): a compact, Blender-style layout. It opens in dark mode; a light theme is under View.
- **Menu bar.** File, Edit, View, Add, Tools and Help. Every command shows its shortcut; Help → Keyboard shortcuts (`?`) lists them all.
- **Scene.** A project holds several lamps. The Scene tab is the outliner: add, duplicate, delete, hide, rename and place lamps. Move (`G`) and Rotate (`R`) give a gizmo in the view. Only the active lamp rebuilds while you drag a slider; the others keep their last build.
- **Undo / redo.** `Ctrl+Z` / `Ctrl+Shift+Z`, 100 steps; one slider drag is one step.
- **Project files.** File → Save (`Ctrl+S`) writes a `.lumos` file with the lamps and hardware sizes. Opening one checks it: unknown lamp types are dropped, every value is clamped to its range, and files over 2 MB or 50 lamps are refused. The session also autosaves in the browser.
- **View.** 55 mm lens by default (Edit → Camera settings: lens, perspective/orthographic, clip range). Shading is Solid, X-ray or Wireframe (`Z`). Shades and other light-passing parts show at 50 % opacity (Edit → Display settings).
- **Tools.** Measure (`M`): click two points; Shift snaps to a corner. Section (`Shift+S`): a vertical cut through the active lamp, with angle and offset. Slice (`S`): a vertical slider on the right cuts the selected part at any height, with the layer number at 0.2 mm. Light bulbs (`L`): a lit bulb and a warm light in each lamp.
- **Panels.** One column on each side, with icon tabs on top: Scene, Catalogue, Shape, Hardware, Import on the left; Export, Colours, Checks on the right. In portrait they sit above and below the view. Drag an edge to resize; tap the active tab, or press `T` / `N`, to collapse a panel.
- **Progressive disclosure.** Setting groups start collapsed except the first. A dot marks a group that differs from its defaults.
- **Audit.** The layout was checked with a Playwright audit at desktop, tablet and phone sizes in both orientations. It checks for clipped text (including dropdown options), overlaps, off-screen controls, and how much of the screen the view gets.
