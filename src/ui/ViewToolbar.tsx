import { useState } from "react";
import { Icon, type IconName } from "./icons";

export type View = "iso" | "front" | "top";

const VIEWS: [View, string, IconName][] = [["iso", "3/4 view", "iso"], ["front", "Front", "front"], ["top", "Top", "top"]];

/** Floating bar over the 3D view: camera views, grid, and the main action (download everything). */
export function ViewToolbar({ view, setView, refit, grid, setGrid, canExport, exportAll }: {
  view: View; setView: (v: View) => void; refit: () => void; grid: boolean; setGrid: (g: boolean) => void; canExport: boolean; exportAll: () => void;
}) {
  return (
    <div className="toolbar" role="toolbar" aria-label="View">
      <button onClick={refit} title="Fit lamp in view" aria-label="Fit view"><Icon name="fit" /><span>Fit</span></button>
      {VIEWS.map(([v, label, icon]) => (
        <button key={v} aria-pressed={view === v} onClick={() => setView(v)} title={label} aria-label={label}><Icon name={icon} /><span>{label}</span></button>
      ))}
      <button aria-pressed={grid} onClick={() => setGrid(!grid)} title="Show print-bed grid" aria-label="Grid"><Icon name="grid" /><span>Grid</span></button>
      <span className="sep" aria-hidden="true" />
      <button className="primary" disabled={!canExport} onClick={exportAll} title="Download every part as STEP, STL and 3MF (.zip)" aria-label="Download all"><Icon name="zip" /><span>Download all</span></button>
    </div>
  );
}

/** Compact "⚠ N" chip; the list opens on demand (the Checks tab has it too). */
export function WarnChip({ warnings }: { warnings: string[] }) {
  const [open, setOpen] = useState(false);
  if (!warnings.length) return null;
  return (
    <div className="warnchip" role="note">
      <button aria-expanded={open} onClick={() => setOpen(!open)} title="Fit and print warnings"><Icon name="warn" size={18} /><span>{warnings.length} {warnings.length === 1 ? "warning" : "warnings"}</span></button>
      {open && <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
    </div>
  );
}
