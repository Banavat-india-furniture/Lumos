import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

/** Modal on the native <dialog>: focus trap, Esc and the backdrop come from the browser. */
export function Dialog({ title, open, close, children }: { title: string; open: boolean; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={close} onClick={(e) => { if (e.target === ref.current) close(); }} aria-label={title}>
      <header><h2>{title}</h2><button className="icon-btn ghost" onClick={close} aria-label="Close" title="Close (Esc)"><Icon name="close" /></button></header>
      <div className="dialog-body">{open && children}</div>
    </dialog>
  );
}
