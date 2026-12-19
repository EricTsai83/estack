import { useEffect, useRef, type ReactNode } from "react";
import {
  Check,
  CircleAlert,
  Clock3,
  LoaderCircle,
  Minus,
  X,
} from "lucide-react";
import { type State } from "./github";

export function ago(time?: string | null) {
  if (!time) return "Never";
  const seconds = Math.max(0, (Date.now() - Date.parse(time)) / 1000);
  for (const [size, unit] of [
    [31536000, "y"],
    [2592000, "mo"],
    [86400, "d"],
    [3600, "h"],
    [60, "m"],
  ] as const) {
    if (seconds >= size) return Math.floor(seconds / size) + unit + " ago";
  }
  return "just now";
}

export function Status({
  value,
  failed,
  compact = false,
}: {
  value?: State;
  failed?: boolean;
  compact?: boolean;
}) {
  const label = value ?? (failed ? "Unavailable" : "Loading");
  const Icon =
    label === "Loading"
      ? LoaderCircle
      : label === "Success"
        ? Check
        : label === "Failed"
          ? X
          : label === "Pending"
            ? Clock3
            : label === "Unavailable"
              ? CircleAlert
              : Minus;
  return (
    <span className={"status " + label.split(" ")[0]} title={label}>
      <span className="bubble">
        <Icon size={11} strokeWidth={3} />
      </span>
      <span className={compact ? "sr" : ""}>{label}</span>
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function GithubMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .5C5.4.5 0 5.9 0 12.5c0 5.3 3.44 9.8 8.2 11.38.6.11.82-.26.82-.58v-2.24c-3.34.72-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.31-.54-1.52.12-3.18 0 0 1-.32 3.3 1.23a11.4 11.4 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.66.24 2.87.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.6-2.81 5.62-5.48 5.92.43.37.82 1.1.82 2.22v3.31c0 .32.22.7.83.58A12 12 0 0 0 24 12.5C24 5.9 18.63.5 12 .5Z" />
    </svg>
  );
}

export function Tile({ index }: { index: number }) {
  const n = index % 3;
  return (
    <svg
      className={"tile t" + n}
      width="44"
      height="44"
      viewBox="0 0 24 24"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {n === 0 ? (
        <>
          <path fill="#ffab59" d="M16 4h4v1h1v4h-1v1h-4V9h-1V5h1z" />
          <path
            fill="#dc6642"
            d="M1 19h2v-3h2v-3h2v-3h2V7h2V5h2v3h2v3h2v3h2v3h2v2h2v2H1z"
          />
          <path fill="#963f36" d="M12 8h2v3h2v3h2v2h2v2h2v2H9v-3h2v-3h1z" />
          <path
            fill="#fffaf1"
            d="M11 5h2v3h2v3h1v2h-3v-2h-2v2H9v-1H7v-2h2V8h2z"
          />
        </>
      ) : n === 1 ? (
        <>
          <path
            fill="#35776c"
            d="M11 3h2v2h1v2h2v2h-2v1h2v2h2v2h-3v1h2v2h2v2H5v-2h2v-2h2v-1H6v-2h2v-2h2V9H8V7h2V5h1z"
          />
          <path
            fill="#1a514c"
            d="M12 3h1v2h1v2h2v2h-2v1h2v2h2v2h-3v1h2v2h2v2h-7z"
          />
          <path fill="#704638" d="M11 19h3v3h-3z" />
          <path fill="#70b594" d="M7 17h3v1H7zm1-5h3v1H8zm2-5h2v1h-2z" />
        </>
      ) : (
        <>
          <path
            fill="#7a64b7"
            d="M3 16h2v-2h2v-2h2V9h3V7h3V5h5v6h-2v3h-2v2h-2v2h-3v2H6v-2H3z"
          />
          <path
            fill="#544481"
            d="M6 19h4v-2h3v-2h2v-2h2v-3h2V5h1v7h-2v3h-2v2h-2v2h-4v2H6z"
          />
          <path fill="white" d="M12 9h4v4h-4z" />
          <path
            fill="#aa86ed"
            d="M4 20h2v2H4zm-2-2h2v2H2zM6 5h1V3h1v2h2v1H8v2H7V6H6zm12 12h2v2h-2z"
          />
        </>
      )}
    </svg>
  );
}
