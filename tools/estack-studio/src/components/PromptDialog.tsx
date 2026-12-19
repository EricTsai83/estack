import { useEffect, useRef, useState } from "react";
import { copyText, isStatic } from "../lib/store.ts";

export function PromptDialog({ prompt, onClose }: { prompt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  const copyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const d = ref.current;
    if (d && !d.open) d.showModal();
    // showModal focuses the first button (Close); start on the action instead.
    copyRef.current?.focus();
    // However the dialog closes (Close, Esc), focus goes back to the button that opened it.
    return () => opener?.focus({ preventScroll: true });
  }, []);

  const save = async (): Promise<string | null> => {
    if (savedPath) return savedPath;
    try {
      const res = await fetch("/api/requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ markdown: prompt }) });
      if (!res.ok) return null;
      const { path } = (await res.json()) as { path?: string };
      if (path) setSavedPath(path);
      return path ?? null;
    } catch {
      return null;
    }
  };

  /** A static snapshot has nowhere to save to, so the prompt is handed over as a file instead. */
  const download = () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
    const url = URL.createObjectURL(new Blob([prompt], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `estack-studio-request-${stamp}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus({ text: `Downloaded ${a.download}`, ok: true });
  };

  return (
    <dialog ref={ref} className="prompt-dialog" onClose={onClose} aria-labelledby="pd-title">
      <div className="pd-head">
        <b id="pd-title">Generated prompt</b>
        <span className="sp" />
        <button className="btn" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <p className="muted small">
        {isStatic
          ? "Paste it into an agent thread in the estack repository. This is a static snapshot and does not follow skill edits: the prompt names the snapshot's commit, so the agent checks each quote is still there first. To see the result, open the studio locally, or wait for the online copy to redeploy once the change is merged."
          : "Paste it into an agent thread. When the agent edits a skill this page updates by itself; handled notes are marked \"Source changed\"."}
      </p>
      <textarea readOnly value={prompt} aria-label="Full prompt" />
      <div className="row">
        <button
          className="btn primary"
          ref={copyRef}
          onClick={async () => setStatus((await copyText(prompt)) ? { text: "Copied the full prompt", ok: true } : { text: "Copy failed; select all in the box above and copy by hand", ok: false })}
        >
          Copy full prompt
        </button>
        {isStatic && (
          <button className="btn" onClick={download}>
            Download as .md
          </button>
        )}
        {!isStatic && (
          <button
            className="btn"
            onClick={async () => {
              const p = await save();
              if (!p) return setStatus({ text: "Could not save; use \"Copy full prompt\" instead", ok: false });
              const short = `Change the estack skills as the notes in \`${p}\` ask.`;
              setStatus(
                (await copyText(short))
                  ? { text: `Saved as ${p} and copied a short prompt`, ok: true }
                  : { text: `Saved as ${p}, but the copy failed`, ok: false },
              );
            }}
          >
            Save and copy a short prompt
          </button>
        )}
        <span className={`toast ${status && !status.ok ? "bad" : ""}`} role="status">{status?.text}</span>
      </div>
    </dialog>
  );
}
