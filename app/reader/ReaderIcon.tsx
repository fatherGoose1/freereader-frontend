const paths = {
  subscriptions: "M4 5a15 15 0 0 1 15 15M4 11a9 9 0 0 1 9 9M7 18a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z",
  refresh: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
  book: "M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15",
  school: "M2 9.5 12 4l10 5.5L12 15 2 9.5Zm3 3V18c0 1.7 3.1 3 7 3s7-1.3 7-3v-5.5M22 9.5V15",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  scan: "M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M3 12h18M8 8h8M8 16h8",
  link: "m10 13 4-4m-6 1-3 3a4 4 0 0 0 6 6l3-3m-4-8 3-3a4 4 0 0 1 6 6l-3 3",
  text: "M4 5h16M12 5v15m-4 0h8",
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  sort: "M4 5h16M4 12h11M4 19h6",
  folder: "M3 7V4h6l3 3h9v13H3Z",
  plus: "M12 5v14M5 12h14",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  back: "M19 12H5m5-5-5 5 5 5",
  play: "m8 4 12 8-12 8Z",
  pause: "M8 5v14M16 5v14",
  next: "m5 5 10 7-10 7ZM19 5v14",
  previous: "m19 5-10 7 10 7ZM5 5v14",
  settings: "M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6",
  expand: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  shrink: "M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6",
  close: "m6 6 12 12M6 18 18 6",
  user: "M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M4 21v-3a8 8 0 0 1 16 0v3",
  headphones: "M4 14V11a8 8 0 0 1 16 0v3M4 12H2v8h5v-8Zm16 0h2v8h-5v-8Z",
  crown: "M2 7l5 4 5-7 5 7 5-4-2 12H4L2 7Zm2.5 9h15",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  chevronUp: "m6 15 6-6 6 6",
  chevronDown: "m6 9 6 6 6-6",
} as const;

export default function ReaderIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
