import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Bounds, Html, OrbitControls, TransformControls, useBounds } from "@react-three/drei";
import { BackSide, Box3, Quaternion, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Mesh as TMesh, PerspectiveCamera, Plane, Vector3 } from "three";
import { look } from "../catalogue/filaments";
import type { PreviewPart } from "../cad/build";
import type { Assembly, Pose, Vec3 } from "../lamps/types";
import type { Dims } from "../hardware/library";
import { explode, poseBox, poseCenter } from "./explode";
import { meshVolume } from "./bom";
import type { Lamp } from "./doc";

export type Shown = PreviewPart & { scale: Vec3 };
export type View = "iso" | "front" | "side" | "top";
export type Shading = "solid" | "xray" | "wire";
export type Tool = "select" | "move" | "rotate" | "measure";
export type CameraSettings = { lens: number; ortho: boolean; near: number; far: number };
export const CAMERA_DEFAULT: CameraSettings = { lens: 55, ortho: false, near: 1, far: 20000 };
export type Sel = { lamp: string; part: string } | null;

/** Parts light passes through: they get the display opacity and glow when the bulb is on. */
export const TRANSLUCENT = /^(shade|cover|column|coupler)/;
const WARM = "#ffb46b"; // ~2700 K
const CUT = "#ff8c1a";
const OVERHANG = "#e5484d";

function PartMesh({ part, colour, lampId, opacity, shading, selected, glow, clip, fade, oh, onPick }: {
  part: Shown; colour: number; lampId: string; opacity: number; shading: Shading; selected: boolean; glow: boolean;
  clip: Plane[]; fade: boolean; oh?: number[]; onPick: (e: ThreeEvent<MouseEvent>, part: string) => void;
}) {
  const m = look(colour);
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(part.vertices), 3));
    g.setIndex(part.triangles);
    if (part.normals) g.setAttribute("normal", new BufferAttribute(new Float32Array(part.normals), 3));
    else g.computeVertexNormals();
    // Signed volume: negative means the triangles face inward, so front and back swap for the cut-face trick.
    g.userData.inward = meshVolume(part.vertices, part.triangles) < 0;
    return g;
  }, [part.vertices, part.triangles, part.normals]);
  useEffect(() => () => geo.dispose(), [geo]);
  // Overhanging faces, as their own triangles, painted red over the part.
  const ohGeo = useMemo(() => {
    if (!oh?.length) return null;
    const v = part.vertices, t = part.triangles, pos = new Float32Array(oh.length * 9);
    oh.forEach((f, k) => { for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) pos[k * 9 + j * 3 + c] = v[t[3 * f + j] * 3 + c]; });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    return g;
  }, [oh, part.vertices, part.triangles]);
  useEffect(() => () => ohGeo?.dispose(), [ohGeo]);
  const pose: Pose = part.pose ?? {};
  const a = fade ? 0.15 : shading === "xray" ? 0.35 : TRANSLUCENT.test(part.name) ? opacity : m.opacity;
  const transparent = a < 1;
  const emissive = selected ? CUT : glow ? WARM : m.emissive;
  const ei = selected ? 0.35 : glow ? 0.9 : m.emissiveIntensity;
  const cut = clip.length > 0;
  return (
    <group position={pose.at ?? [0, 0, 0]} rotation={(pose.rot ? pose.rot.map((d) => (d * Math.PI) / 180) : [pose.flip ? Math.PI : 0, 0, 0]) as Vec3}>
      <mesh geometry={geo} scale={part.scale} userData={{ lamp: lampId, part: part.name }} onClick={(e) => onPick(e, part.name)}>
        <meshStandardMaterial key={`${transparent}${cut}`} color={m.color} roughness={m.roughness} metalness={m.metalness} emissive={emissive} emissiveIntensity={ei}
          transparent={transparent} opacity={a} depthWrite={!transparent} side={cut ? (geo.userData.inward ? BackSide : FrontSide) : DoubleSide} wireframe={shading === "wire"} clippingPlanes={clip} />
      </mesh>
      {ohGeo && !fade && (
        <mesh geometry={ohGeo} scale={part.scale} raycast={() => null}>
          <meshBasicMaterial color={OVERHANG} side={DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} clippingPlanes={clip} transparent opacity={0.75} depthWrite={false} />
        </mesh>
      )}
      {/* Cut faces: the inside of a clipped solid shows through the cut; paint it flat orange so walls read as caps. */}
      {cut && !fade && shading !== "wire" && (
        <mesh geometry={geo} scale={part.scale} raycast={() => null}>
          <meshBasicMaterial color={CUT} side={geo.userData.inward ? FrontSide : BackSide} clippingPlanes={clip} />
        </mesh>
      )}
    </group>
  );
}

/** A see-through rod from a to b: the pieces of the hardware ghosts. Not pickable, never exported. */
function Rod({ a, b, r, color, opacity }: { a: Vec3; b: Vec3; r: number; color: string; opacity: number }) {
  const va = new Vector3(...a), d = new Vector3(...b).sub(va), len = d.length();
  if (len < 1e-6) return null;
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
  return (
    <mesh position={va.addScaledVector(d, 0.5).toArray() as Vec3} quaternion={q} raycast={() => null}>
      <cylinderGeometry args={[r, r, len, 32]} />
      <meshStandardMaterial color={color} transparent opacity={opacity} depthWrite={false} roughness={0.5} />
    </mesh>
  );
}

const HOLDER = "#ffd23f", WIRE = "#2ecc71";
const along = (o: Vec3, d: Vec3, t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];

/** The bulb holder as it sits in the lamp, from the measured dims: body, skirt ring and threaded nipple. */
function HolderGhost({ asm, dims }: { asm: Assembly; dims: Dims }) {
  const { seat, dir } = asm, L = dims.length || 40, o = 0.45;
  return (
    <group>
      <Rod a={seat} b={along(seat, dir, L)} r={(dims.body || 30) / 2} color={HOLDER} opacity={o} />
      {dims.skirt > 0 && <Rod a={along(seat, dir, 0.6 * L - 2)} b={along(seat, dir, 0.6 * L + 2)} r={dims.skirt / 2} color={HOLDER} opacity={o} />}
      {dims.nippleOD > 0 && <Rod a={along(seat, dir, -10)} b={seat} r={dims.nippleOD / 2} color={HOLDER} opacity={o} />}
    </group>
  );
}

function Wire({ pts }: { pts: Vec3[] }) {
  return <group>{pts.slice(1).map((b, i) => <Rod key={i} a={pts[i]} b={b} r={3} color={WIRE} opacity={0.5} />)}</group>;
}

/** Exploded wire: each point moves with the part it runs through (the seat with the holder), so the wire still threads the parts. */
function wirePts(wire: Vec3[], boxes: [Vec3, Vec3][], off: Vec3[], hold: Vec3): Vec3[] {
  return wire.map((q, i) => {
    const k = i === 0 ? -1 : boxes.findIndex(([lo, hi]) => q.every((v, j) => v >= lo[j] - 1 && v <= hi[j] + 1));
    const o = k < 0 ? (i === 0 ? hold : [0, 0, 0]) : off[k];
    return [q[0] + o[0], q[1] + o[1], q[2] + o[2]];
  });
}

/** One warm point light where the bulb sits: in front of the holder when the lamp knows its assembly, else in the middle of the translucent parts. */
function Bulb({ parts, bulb, fixed }: { parts: Shown[]; bulb: { d: number; l: number; len: number }; fixed?: Vec3 }) {
  const [at, setAt] = useState<Vec3 | null>(null);
  const self = useRef<Group>(null);
  useLayoutEffect(() => {
    if (fixed) return setAt(fixed);
    const g = self.current?.parent?.parent; // the lamp group (the holder group in between sits at 0 without an assembly)
    if (!g) return;
    g.updateWorldMatrix(true, true);
    const box = new Box3();
    g.traverse((o) => { if (o instanceof TMesh && o.userData.part && (TRANSLUCENT.test(o.userData.part) || !parts.some((p) => TRANSLUCENT.test(p.name)))) box.expandByObject(o); });
    if (box.isEmpty()) return setAt(null);
    setAt(g.worldToLocal(box.getCenter(new Vector3())).toArray() as Vec3);
  }, [parts, bulb.len, bulb.l, fixed?.[0], fixed?.[1], fixed?.[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = Math.max(4, (bulb.d || 30) / 2);
  return (
    <group ref={self} position={at ?? [0, 0, 0]} visible={!!at}>
      <mesh raycast={() => null} scale={bulb.l && bulb.l < bulb.d ? [1, 1, 0.35] : [1, 1, 1]}>
        <sphereGeometry args={[r, 24, 16]} />
        <meshBasicMaterial color="#fff3dc" toneMapped={false} />
      </mesh>
      <pointLight color={WARM} intensity={400} distance={2500} decay={1} />
    </group>
  );
}

/** Frame the active lamp from a fixed direction when asked (lamp type, view, F key), not on every slider tick. */
function FitView({ fitKey, count, view, target }: { fitKey: string; count: number; view: View; target: string }) {
  const bounds = useBounds();
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!count) return;
    const obj = scene.getObjectByName(target);
    const { center: c, distance: d } = (obj ? bounds.refresh(obj) : bounds.refresh()).getSize();
    const dir = view === "front" ? [0, -1, 0] : view === "side" ? [1, 0, 0] : view === "top" ? [0, -0.01, 1] : [1, -1, 0.8];
    const k = d / Math.hypot(dir[0], dir[1], dir[2]);
    bounds.to({ position: [c.x + k * dir[0], c.y + k * dir[1], c.z + k * dir[2]], target: [c.x, c.y, c.z] });
  }, [fitKey, count, view, bounds, scene, target]);
  return null;
}

function Lens({ cam }: { cam: CameraSettings }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (camera instanceof PerspectiveCamera) { camera.filmGauge = 36; camera.setFocalLength(cam.lens); }
    camera.near = cam.near;
    camera.far = cam.far;
    camera.updateProjectionMatrix();
  }, [camera, cam]);
  return null;
}

/** World z-range of the selected part, for the slicer. */
function SliceRange({ sel, version, report }: { sel: Sel; version: unknown; report: (r: [number, number] | null) => void }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!sel) return report(null);
    let hit: TMesh | undefined;
    scene.traverse((o) => { if (!hit && o instanceof TMesh && o.userData.lamp === sel.lamp && o.userData.part === sel.part) hit = o; });
    if (!hit) return report(null);
    const b = new Box3().setFromObject(hit);
    report([b.min.z, b.max.z]);
  }, [sel, version, scene, report]);
  return null;
}

export type ViewportProps = {
  lamps: Lamp[]; active: string; partsOf: (l: Lamp) => Shown[];
  shading: Shading; grid: boolean; theme: "dark" | "light"; cam: CameraSettings; shadeOpacity: number;
  bulbs: boolean; bulb: { d: number; l: number; len: number };
  section: { on: boolean; angle: number; offset: number }; slice: { on: boolean; z: number };
  tool: Tool; sel: Sel; select: (s: Sel, lamp?: string) => void; place: (id: string, at: [number, number], rotZ: number) => void;
  measure: Vec3[]; addMeasure: (p: Vec3) => void; onSliceRange: (r: [number, number] | null) => void;
  view: View; fitKey: string; extras?: ReactNode;
  /** Overhanging faces of a part (print orientation), or nothing when the overlay is off. */
  overhangOf?: (part: Shown) => number[] | undefined;
  /** Where the bulb holder and wire sit in a lamp, when its type knows. */
  assemblyOf?: (l: Lamp) => Assembly | undefined;
  dims: Dims; hardware: boolean; exploded: boolean;
};

export function Viewport(p: ViewportProps) {
  const { lamps, active, partsOf, shading, grid, theme, cam, shadeOpacity, bulbs, bulb, section, slice, tool, sel, select, place, measure, addMeasure, view, fitKey, extras } = p;
  const tc = useRef<{ object?: Group } | null>(null);
  const sectionPlane = useMemo(() => new Plane(), []);
  const slicePlane = useMemo(() => new Plane(new Vector3(0, 0, -1), 0), []);
  const act = lamps.find((l) => l.id === active);
  if (act) {
    const a = (section.angle * Math.PI) / 180, n = new Vector3(-Math.sin(a), Math.cos(a), 0);
    sectionPlane.set(n, -(n.x * act.at[0] + n.y * act.at[1]) - section.offset); // keeps the back half (seen from the front view)
  }
  slicePlane.constant = slice.z;
  const sliceOn = slice.on && !!sel;
  const pick = (lampId: string) => (e: ThreeEvent<MouseEvent>, part: string) => {
    if (e.delta > 4) return; // an orbit drag, not a click
    e.stopPropagation();
    if (tool === "measure") {
      let v = e.point.clone();
      if (e.nativeEvent.shiftKey && e.face) { // snap to the nearest corner of the hit triangle
        const pos = (e.object as TMesh).geometry.getAttribute("position");
        v = [e.face.a, e.face.b, e.face.c].map((i) => new Vector3().fromBufferAttribute(pos, i).applyMatrix4(e.object.matrixWorld)).sort((x, y) => x.distanceTo(e.point) - y.distanceTo(e.point))[0];
      }
      return addMeasure(v.toArray() as Vec3);
    }
    select({ lamp: lampId, part }, lampId);
  };
  const activeParts = act ? partsOf(act) : [];
  const gridColours = theme === "dark" ? ["#5a5a5a", "#3a3a3a"] : ["#a9a49a", "#cfcac0"];

  const lampNode = (l: Lamp) => {
    const parts = partsOf(l), isActive = l.id === active;
    const asm = p.assemblyOf?.(l), L = p.dims.length || 40;
    // Exploded: parts and the holder (with its bulb and wire) spread apart in stacking order.
    const scaled = parts.map((q) => [0, 1].map((k) => q.bbox[k].map((v, i) => v * q.scale[i])) as [number[], number[]]);
    const centres = parts.map((q, k) => poseCenter(scaled[k], q.pose));
    if (asm) centres.push(along(asm.seat, asm.dir, L / 2));
    const off = p.exploded ? explode(centres) : null;
    const hwOff = (asm && off?.[parts.length]) || ([0, 0, 0] as Vec3);
    const bulbAt = asm ? along(asm.seat, asm.dir, L + (bulb.l || 30) / 2) : undefined;
    const body = (
      <>
        {parts.map((q, k) => {
          const isSel = !!sel && sel.lamp === l.id && sel.part === q.name;
          const clip = [...(section.on ? [sectionPlane] : []), ...(sliceOn && isSel ? [slicePlane] : [])];
          return <group key={q.name} position={off?.[k] ?? [0, 0, 0]}><PartMesh part={q} lampId={l.id} colour={(TRANSLUCENT.test(q.name) ? l.params.shadeColour : l.params.baseColour) ?? 0}
            opacity={shadeOpacity} shading={shading} selected={isSel && !sliceOn} glow={bulbs && TRANSLUCENT.test(q.name)} clip={clip} fade={sliceOn && !isSel} oh={p.overhangOf?.(q)} onPick={pick(l.id)} /></group>;
        })}
        <group position={hwOff}>
          {asm && p.hardware && !sliceOn && <HolderGhost asm={asm} dims={p.dims} />}
          {bulbs && !sliceOn && <Bulb parts={parts} bulb={bulb} fixed={bulbAt} />}
        </group>
        {asm && p.hardware && !sliceOn && asm.wire.length > 1 && <Wire pts={off ? wirePts(asm.wire, parts.map((q, k) => poseBox(scaled[k], q.pose)), off, hwOff) : asm.wire} />}
        {isActive && extras}
      </>
    );
    const props = { name: `lamp-${l.id}`, position: [l.at[0], l.at[1], 0] as Vec3, rotation: [0, 0, (l.rotZ * Math.PI) / 180] as Vec3 };
    if (isActive && (tool === "move" || tool === "rotate"))
      return (
        <TransformControls key={l.id} ref={tc as never} {...props} mode={tool === "move" ? "translate" : "rotate"} showZ={tool === "rotate"} showX={tool === "move"} showY={tool === "move"} size={0.8}
          onMouseUp={() => { const o = tc.current?.object; if (o) place(l.id, [Math.round(o.position.x * 10) / 10, Math.round(o.position.y * 10) / 10], Math.round(((o.rotation.z * 180) / Math.PI) * 10) / 10); }}>
          {body}
        </TransformControls>
      );
    return <group key={l.id} {...props}>{body}</group>;
  };

  return (
    <Canvas key={cam.ortho ? "o" : "p"} orthographic={cam.ortho} camera={{ position: [400, -400, 340], up: [0, 0, 1], near: cam.near, far: cam.far, ...(cam.ortho ? { zoom: 2 } : {}) }}
      gl={{ alpha: true, localClippingEnabled: true } as never} onCreated={(s) => { (window as unknown as { __three: unknown }).__three = s; /* test hook: camera + scene */ }} onPointerMissed={() => tool !== "measure" && select(null)}>
      {!cam.ortho && <Lens cam={cam} />}
      <ambientLight intensity={bulbs ? 0.15 : 0.5} />
      <directionalLight position={[200, -300, 400]} intensity={bulbs ? 0.45 : 1.5} />
      <hemisphereLight args={["#ffffff", "#444444", bulbs ? 0.1 : 0.35]} />
      {grid && <gridHelper key={theme} args={[2000, 100, gridColours[0], gridColours[1]]} rotation={[Math.PI / 2, 0, 0]} />}
      <Bounds margin={1.4} maxDuration={0.3}>
        {lamps.filter((l) => !l.hidden || l.id === active).map(lampNode)}
        <FitView fitKey={fitKey} count={activeParts.length} view={view} target={`lamp-${active}`} />
      </Bounds>
      <SliceRange sel={slice.on ? sel : null} version={activeParts} report={p.onSliceRange} />
      {measure.length > 0 && (
        <group>
          {measure.map((q, i) => <mesh key={i} position={q} raycast={() => null}><sphereGeometry args={[2.2, 12, 8]} /><meshBasicMaterial color={CUT} depthTest={false} toneMapped={false} /></mesh>)}
          {measure.length === 2 && (
            <>
              <line>
                <bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array([...measure[0], ...measure[1]]), 3]} /></bufferGeometry>
                <lineBasicMaterial color={CUT} depthTest={false} />
              </line>
              <Html position={measure[0].map((v, i) => (v + measure[1][i]) / 2) as Vec3} center className="measure-label">
                {new Vector3(...measure[0]).distanceTo(new Vector3(...measure[1])).toFixed(1)} mm
              </Html>
            </>
          )}
        </group>
      )}
      <OrbitControls makeDefault />
    </Canvas>
  );
}
