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
