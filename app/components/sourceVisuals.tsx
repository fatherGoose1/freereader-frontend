export type SourceId =
  | "drive"
  | "onedrive"
  | "sharepoint"
  | "dropbox"
  | "rss"
  | "articles"
  | "epub"
  | "pdf"
  | "textbooks"
  | "reports";

export type SourceMeta = {
  id: SourceId;
  label: string;
  color: string;
};

// Source nodes sit around a centered ellipse. Values are percentages of the
// stage width/height and are shared between the HTML labels and canvas field.
export const NODE_ELLIPSE = { rx: 38, ry: 36 } as const;

export function nodePercentPosition(index: number) {
  const angle = ((-90 + index * 36) * Math.PI) / 180;
  return {
    x: 50 + NODE_ELLIPSE.rx * Math.cos(angle),
    y: 50 + NODE_ELLIPSE.ry * Math.sin(angle),
  };
}

export const SOURCES: SourceMeta[] = [
  { id: "drive", label: "Google Drive", color: "#4ade80" },
  { id: "onedrive", label: "OneDrive", color: "#38bdf8" },
  { id: "sharepoint", label: "SharePoint", color: "#2dd4bf" },
  { id: "dropbox", label: "Dropbox", color: "#60a5fa" },
  { id: "rss", label: "RSS feeds", color: "#fb923c" },
  { id: "articles", label: "Articles", color: "#c084fc" },
  { id: "epub", label: "EPUBs", color: "#818cf8" },
  { id: "pdf", label: "PDFs", color: "#fb7185" },
  { id: "textbooks", label: "Textbooks", color: "#fbbf24" },
  { id: "reports", label: "Reports", color: "#22d3ee" },
];

export function SourceGlyph({ id }: { id: SourceId }) {
  switch (id) {
    case "drive":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g transform="translate(0 1.5) scale(.75)">
            <path fill="#0F9D58" d="M10.6 0H21L5.3 27.4 0 18.3Z" />
            <path fill="#F4B400" d="M21 0H10.6l10.6 18.3H32Z" />
            <path fill="#4285F4" d="M10.6 18.3H32l-5.3 9.1H5.3Z" />
            <path fill="#1967D2" d="M0 18.3h10.6l-5.3 9.1Z" />
            <path fill="#DB4437" d="M21.2 18.3H32l-5.3 9.1Z" />
            <path fill="#188038" d="M10.6 0H21l-5.2 9.1Z" />
          </g>
        </svg>
      );
    case "onedrive":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g transform="translate(0 4.2) scale(.09375)">
            <path fill="#0364b8" d="m154.66 110.682 52.842-50.534c-10.976-42.8-54.57-68.597-97.37-57.62a80 80 0 0 0-46.952 33.51c.817-.02 91.48 74.644 91.48 74.644" />
            <path fill="#0078d4" d="m97.618 45.552-.002.009a63.7 63.7 0 0 0-33.619-9.543c-.274 0-.544.017-.818.02C27.852 36.476-.432 65.47.005 100.798a63.97 63.97 0 0 0 11.493 35.798l79.165-9.915 60.694-48.94z" />
            <path fill="#1490df" d="M207.502 60.148a53 53 0 0 0-3.51-.131 51.8 51.8 0 0 0-20.61 4.254l-.002-.005-32.022 13.475 35.302 43.607 63.11 15.341c13.62-25.283 4.164-56.82-21.12-70.44a52 52 0 0 0-21.148-6.1" />
            <path fill="#28a8ea" d="M11.498 136.596a63.91 63.91 0 0 0 52.5 27.417h139.994a51.99 51.99 0 0 0 45.778-27.323l-98.413-58.95z" />
          </g>
        </svg>
      );
    case "sharepoint":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="16.4" cy="9.3" r="4.1" fill="#35bfc0" />
          <circle cx="17.1" cy="14.4" r="4.7" fill="#128d90" />
          <rect x="2" y="4.6" width="12.4" height="14.8" rx="2.6" fill="#04797c" />
          <path
            fill="#fff"
            d="M11.3 8.6c-.6-.4-1.4-.6-2.2-.6-1.6 0-2.8.8-2.8 2.1 0 1.3 1 1.8 2.1 2.2.7.2 1 .4 1 .8 0 .3-.4.5-1 .5-.8 0-1.5-.3-2.1-.8l-.6 1.3c.7.5 1.7.8 2.8.8 1.8 0 2.9-.8 2.9-2.2 0-1.3-.9-1.8-2.2-2.2-.7-.2-1-.4-1-.7 0-.3.3-.5.8-.5.6 0 1.2.2 1.7.5l.6-1.2Z"
          />
        </svg>
      );
    case "dropbox":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#3b8bff"
            d="M6 1.807 0 5.629l6 3.822 6.001-3.822L6 1.807zm12 0-6 3.822 6 3.822 6-3.822-6-3.822zM0 13.274l6 3.822 6.001-3.822L6 9.452l-6 3.822zm18-3.822-6 3.822 6 3.822 6-3.822-6-3.822zM6 18.371l6.001 3.822 6-3.822-6-3.822L6 18.371z"
          />
        </svg>
      );
    case "rss":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#ff7a2f" />
          <circle cx="7.4" cy="16.6" r="2.1" fill="#fff" />
          <path d="M7.4 10.7a5.9 5.9 0 0 1 5.9 5.9" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M7.4 6a10.6 10.6 0 0 1 10.6 10.6" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
    case "articles":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#9b6dff" />
          <rect x="6" y="6" width="12" height="3.1" rx="1.2" fill="#fff" />
          <rect x="6" y="11.2" width="5.3" height="6.9" rx="1.2" fill="#fff" opacity=".72" />
          <rect x="13" y="11.2" width="5" height="1.7" rx=".85" fill="#fff" />
          <rect x="13" y="14.3" width="5" height="1.7" rx=".85" fill="#fff" opacity=".74" />
          <rect x="13" y="17.4" width="3.2" height="1.7" rx=".85" fill="#fff" opacity=".55" />
        </svg>
      );
    case "epub":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#6f6bff" />
          <path d="M5.8 7.1c1.9-.6 4-.3 5.5.9v8.7c-1.5-1.1-3.6-1.4-5.5-.8V7.1Z" fill="#fff" />
          <path d="M18.2 7.1c-1.9-.6-4-.3-5.5.9v8.7c1.5-1.1 3.6-1.4 5.5-.8V7.1Z" fill="#fff" opacity=".68" />
        </svg>
      );
    case "pdf":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#ff5a6b" />
          <path d="M8 4.9h4.9l3.7 3.7v9.1a1.4 1.4 0 0 1-1.4 1.4H8a1.4 1.4 0 0 1-1.4-1.4V6.3A1.4 1.4 0 0 1 8 4.9Z" fill="#fff" />
          <path d="M12.9 4.9v3.7h3.7" fill="#ffd1d6" />
          <rect x="8.9" y="11" width="6.2" height="1.2" rx=".6" fill="#ff5a6b" />
          <rect x="8.9" y="13.8" width="4.4" height="1.2" rx=".6" fill="#ff5a6b" opacity=".7" />
        </svg>
      );
    case "textbooks":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#f7a92b" />
          <path d="M12 5.7 3.7 9.9 12 14.1l8.3-4.2L12 5.7Z" fill="#fff" />
          <path d="M6.9 12.1v3.5c0 1.4 2.3 2.5 5.1 2.5s5.1-1.1 5.1-2.5v-3.5l-5.1 2.7-5.1-2.7Z" fill="#fff" opacity=".76" />
        </svg>
      );
    case "reports":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#19b6d4" />
          <rect x="5.6" y="13.2" width="2.8" height="5.2" rx="1.1" fill="#fff" opacity=".7" />
          <rect x="10.6" y="9.6" width="2.8" height="8.8" rx="1.1" fill="#fff" />
          <rect x="15.6" y="6" width="2.8" height="12.4" rx="1.1" fill="#fff" opacity=".86" />
        </svg>
      );
  }
}
