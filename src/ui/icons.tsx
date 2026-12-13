// Line icons on a 24 px grid, stroke = currentColor, so they follow the theme and the active-tab colour.
const paths: Record<string, string> = {
  logo: "M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3ZM9.5 19h5M10.5 21.5h3",
  catalogue: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  shape: "M9 3h6M10 3c0 4-4 6-4 11a6 6 0 0 0 12 0c0-5-4-7-4-11M6.5 14h11",
  hardware: "M9 3h6v4H9zM8 7h8v3a4 4 0 0 1-8 0zM12 14v3M10 21h4M12 17v4",
  import: "M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  export: "M12 3v12M7 10l5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  colours: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z",
  checks: "M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6zM8.5 12l2.5 2.5 4.5-5",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  iso: "M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9",
  front: "M5 5h14v14H5zM5 15h14",
  top: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  grid: "M3 9h18M3 15h18M9 3v18M15 3v18M3 3h18v18H3z",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z",
  warn: "M12 4 2.5 20h19zM12 10v4.5M12 17.5v.5",
  zip: "M6 3h9l4 4v14H6zM15 3v4h4M11 7h2M11 10h2M11 13h2M10.5 16h3v3h-3z",
  chevron: "M9 6l6 6-6 6",
  scene: "M4 6h16M4 12h16M4 18h16M2 6h.01M2 12h.01M2 18h.01",
  measure: "M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2",
  slice: "M4 12h16M7 4h10v5H7zM7 15h10v5H7z",
  explode: "M8 3h8v4H8zM8 10h8v4H8zM8 17h8v4H8zM3 5v14M21 5v14",
  overhang: "M3 20h7V9h11M10 9l-6 6M14 9l-4 4",
  section: "M12 3v18M5 6c0-1.7 3-3 7-3M5 18c0 1.7 3 3 7 3M5 6v12",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3Z",
  move: "M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5",
  rotate: "M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4",
  select: "M5 3l12 8-5.5 1.5L9 18z",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  eyeOff: "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2",
  plus: "M12 5v14M5 12h14",
  copy: "M8 8h12v12H8zM4 16V4h12",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
  camera: "M3 8h4l2-3h6l2 3h4v12H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z",
  close: "M6 6l12 12M18 6 6 18",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  base: "M5 20h14M7 20l1.5-8h7L17 20M10 12V8h4v4",
  form: "M8 3c-3 5-3 13 0 18M16 3c3 5 3 13 0 18M8 3h8M8 21h8",
  tiers: "M6 4h12l-2 5H8zM5 9h14l-2 5H7zM4 14h16l-2 6H6z",
  relief: "M4 4h16v16H4zM8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01",
  pattern: "M4 4h16v16H4zM9 9a1.5 1.5 0 1 0 0 .01M15 9a1.5 1.5 0 1 0 0 .01M9 15a1.5 1.5 0 1 0 0 .01M15 15a1.5 1.5 0 1 0 0 .01",
  legs: "M6 4h12M8 4 5 20M16 4l3 16M12 4v16",
  settings: "M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4",
  folder: "M3 6h6l2 2h10v11H3z",
  save: "M5 3h11l3 3v15H5zM8 3v5h7V3M8 14h8v7H8z",
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
