import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export type Side = "a" | "b"; // a = left (landscape) / top (portrait); b = right / bottom
type Sizes = { a: number; b: number; ca: boolean; cb: boolean };
const KEY = "lumos.ui.v2"; // v2: compact panels (v1 sizes were for the roomy Phase-9 layout)
const portraitQuery = matchMedia("(orientation: portrait)");

function usePortrait() {
  const [p, setP] = useState(portraitQuery.matches);
  useEffect(() => {
    const on = () => setP(portraitQuery.matches);
    portraitQuery.addEventListener("change", on);
    return () => portraitQuery.removeEventListener("change", on);
  }, []);
  return p;
}

const span = (portrait: boolean) => (portrait ? innerHeight : innerWidth);
const defaults = (portrait: boolean): Sizes => {
  const s = span(portrait);
  return portrait
    ? { a: Math.round(s * 0.3), b: Math.round(s * 0.17), ca: false, cb: false }
    : { a: Math.round(Math.min(320, Math.max(260, s * 0.18))), b: Math.round(Math.min(300, Math.max(230, s * 0.15))), ca: false, cb: false };
};

/** Keep each panel between its tab bar + some content and 45 % of the screen, and the 3D view ≥ 35 %. */
function clamp(z: Sizes, portrait: boolean): Sizes {
  // landscape: 240 px keeps option texts such as "LED module (round board)" whole at the compact 12 px type
  const s = span(portrait), minA = portrait ? 120 : 240, minB = portrait ? 110 : 210, max = s * 0.45;
  let a = Math.min(max, Math.max(minA, z.a)), b = Math.min(max, Math.max(minB, z.b));
  const free = s * 0.65 - (portrait ? 110 : 0); // portrait: the menu, viewport and status bars share the height too
  const room = free - (z.ca ? 0 : a) - (z.cb ? 0 : b);
  if (room < 0) { const k = free / ((z.ca ? 0 : a) + (z.cb ? 0 : b)); a *= z.ca ? 1 : k; b *= z.cb ? 1 : k; } // tiny screens: shrink both, the view wins
  return { ...z, a: Math.round(a), b: Math.round(b) };
}

/** Panel sizes per orientation, kept between visits. */
export function usePanelSizes() {
  const portrait = usePortrait();
  const o = portrait ? "portrait" : "landscape";
  const [all, setAll] = useState<Record<string, Sizes>>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } });
  const [, redraw] = useState(0);
  useEffect(() => { const on = () => redraw((n) => n + 1); addEventListener("resize", on); return () => removeEventListener("resize", on); }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage off */ } }, [all]);
  const sizes = clamp(all[o] ?? defaults(portrait), portrait);
  const set = (z: Partial<Sizes>) => setAll((m) => ({ ...m, [o]: clamp({ ...sizes, ...z }, portrait) }));
  const reset = () => setAll((m) => ({ ...m, [o]: defaults(portrait) }));
  return { portrait, sizes, set, reset };
}

export type Tab = { id: string; label: string; icon: IconName; badge?: number };

/** One side panel: tab bar, content, and a drag handle on the edge that faces the 3D view. */
export function Panel(props: {
  side: Side; portrait: boolean; tabs: Tab[]; active: string; setActive: (id: string) => void;
  size: number; collapsed: boolean; resize: (px: number) => void; toggle: () => void; children: ReactNode;
}) {
  const { side, portrait, tabs, active, setActive, size, collapsed, resize, toggle, children } = props;
  const drag = useRef<{ at: number; size: number } | null>(null);
  // Growing direction: panel A grows right / down, panel B grows left / up.
  const sign = side === "a" ? 1 : -1;
  const pos = (e: { clientX: number; clientY: number }) => (portrait ? e.clientY : e.clientX);
  const onKey = (e: KeyboardEvent) => {
    const d = ((portrait ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 }) as Record<string, number>)[e.key];
    if (d && !collapsed) { e.preventDefault(); resize(size + d * sign * 16); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
  };
  const tabKey = (e: KeyboardEvent, i: number) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const t = tabs[(i + d + tabs.length) % tabs.length];
    setActive(t.id);
    (e.currentTarget.parentElement?.querySelector(`[data-tab="${t.id}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <aside className={`panel panel-${side}${collapsed ? " collapsed" : ""}`} aria-label={side === "a" ? "Design tools" : "Output"}>
      <div className="tabs" role="tablist" aria-orientation={collapsed && !portrait ? "vertical" : "horizontal"}>
        {tabs.map((t, i) => (
          <button key={t.id} data-tab={t.id} role="tab" id={`tab-${t.id}`} aria-controls={`pane-${side}`} aria-selected={t.id === active && !collapsed}
            tabIndex={t.id === active ? 0 : -1} title={t.label} aria-label={t.label}
            onClick={() => { if (t.id === active && !collapsed) toggle(); else { setActive(t.id); if (collapsed) toggle(); } }} onKeyDown={(e) => tabKey(e, i)}>
            <Icon name={t.icon} />
            <span className="tab-label sr">{t.label}</span>
            {!!t.badge && <span className="badge">{t.badge}</span>}
          </button>
        ))}
        {!collapsed && <span className="tab-title" aria-hidden="true">{tabs.find((t) => t.id === active)?.label}</span>}
      </div>
      {!collapsed && <div className="pane" role="tabpanel" id={`pane-${side}`} aria-labelledby={`tab-${active}`}>{children}</div>}
      <div className="handle" role="separator" tabIndex={0} aria-orientation={portrait ? "horizontal" : "vertical"} aria-valuenow={collapsed ? 0 : size}
        aria-label={`Resize ${side === "a" ? "design" : "output"} panel (Enter: ${collapsed ? "expand" : "collapse"})`} title="Drag to resize · double-click to collapse"
        onPointerDown={(e) => { if (collapsed) return; drag.current = { at: pos(e), size }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current) resize(drag.current.size + (pos(e) - drag.current.at) * sign); }}
        onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
        onDoubleClick={toggle} onKeyDown={onKey} />
    </aside>
  );
}
