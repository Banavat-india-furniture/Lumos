import { useEffect, useRef, useState, type ReactNode } from "react";

export type Item = { label: string; keys?: string[]; run?: () => void; disabled?: boolean; checked?: boolean; sub?: Item[] } | "-";
export type Menu = { label: string; items: Item[] };

/** "Ctrl+Shift+Z" style name of a key press (Cmd counts as Ctrl). */
export function keyName(e: KeyboardEvent) {
  const k = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey && e.key.length > 1 || e.shiftKey && /[A-Z]/i.test(e.key) ? "Shift+" : ""}${k}`;
}
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || (t.tagName === "INPUT" && !["range", "checkbox", "button", "file"].includes((t as HTMLInputElement).type)));

const flat = (items: Item[]): Exclude<Item, "-">[] => items.flatMap((i) => (i === "-" ? [] : i.sub ? flat(i.sub) : [i]));

/** Desktop-style menu bar: click opens, hover switches while one is open, arrows and Esc work, every item's shortcut works globally. */
export function MenuBar({ menus, children }: { menus: Menu[]; children?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const bar = useRef<HTMLElement>(null);
  const latest = useRef(menus);
  latest.current = menus;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]") || (typing(e.target) && e.key !== "Escape")) return; // a dialog owns the keyboard (Esc closes it)
      const name = keyName(e);
      const hit = flat(latest.current.flatMap((m) => m.items)).find((i) => i.keys?.includes(name));
      if (!hit) return;
      e.preventDefault();
      if (!hit.disabled) hit.run?.();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    addEventListener("pointerdown", away);
    return () => removeEventListener("pointerdown", away);
  }, [open]);

  const focusItem = (menu: HTMLElement | null, d: number) => {
    const all = [...(menu?.querySelectorAll<HTMLElement>(":scope > li > [role=menuitem]:not(:disabled), :scope > li > [role=menuitemcheckbox]:not(:disabled)") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + d + all.length) % all.length]?.focus();
  };
  const run = (i: Exclude<Item, "-">) => { setOpen(null); i.run?.(); };

  const list = (items: Item[], label: string): ReactNode => (
    <ul role="menu" aria-label={label} className="menu" onKeyDown={(e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); focusItem(e.currentTarget, e.key === "ArrowDown" ? 1 : -1); }
      if (e.key === "Escape") { e.stopPropagation(); setOpen(null); (bar.current?.querySelector(`[data-menu="${open}"]`) as HTMLElement | null)?.focus(); }
    }}>
      {items.map((i, n) => i === "-" ? <li key={n} role="separator" className="sep" /> : (
        <li key={i.label} className={i.sub ? "has-sub" : undefined}>
          <button role={i.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={i.checked} disabled={i.disabled} aria-haspopup={i.sub ? "menu" : undefined}
            onClick={() => !i.sub && run(i)} onKeyDown={(e) => { if (i.sub && e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); focusItem(e.currentTarget.nextElementSibling as HTMLElement, 1); } }}>
            <span className="check" aria-hidden="true">{i.checked ? "✓" : ""}</span>
            <span className="m-label">{i.label}</span>
            <kbd>{i.sub ? "▸" : i.keys?.[0] ?? ""}</kbd>
          </button>
          {i.sub && list(i.sub, i.label)}
        </li>
      ))}
    </ul>
  );

  return (
    <nav ref={bar} className="menubar" aria-label="Main menu">
      {menus.map((m, n) => (
        <div key={m.label} className="menu-root">
          <button data-menu={n} aria-haspopup="menu" aria-expanded={open === n} className={open === n ? "on" : undefined}
            onClick={() => setOpen(open === n ? null : n)} onPointerEnter={() => open !== null && setOpen(n)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(n); requestAnimationFrame(() => focusItem(e.currentTarget.nextElementSibling as HTMLElement, 1)); }
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const k = (n + (e.key === "ArrowRight" ? 1 : -1) + menus.length) % menus.length; (bar.current?.querySelector(`[data-menu="${k}"]`) as HTMLElement | null)?.focus(); if (open !== null) setOpen(k); }
            }}>{m.label}</button>
          {open === n && list(m.items, m.label)}
        </div>
      ))}
      {children}
    </nav>
  );
}
