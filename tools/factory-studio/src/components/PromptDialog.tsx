import { useEffect, useRef, useState } from "react";
import { copyText, isStatic } from "../lib/store.ts";
import { tr } from "../lib/i18n.ts";

export function PromptDialog({ prompt, onClose }: { prompt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  const copyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const d = ref.current;
    if (d && !d.open) d.showModal();
    // showModal focuses the first button (關閉); start on the action instead.
    copyRef.current?.focus();
    // However the dialog closes (關閉, Esc), focus goes back to the button that opened it.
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

  return (
    <dialog ref={ref} className="prompt-dialog" onClose={onClose} aria-labelledby="pd-title">
      <div className="pd-head">
        <b id="pd-title">{tr("產生的 prompt", "Generated prompt")}</b>
        <span className="sp" />
        <button className="btn" onClick={() => ref.current?.close()}>{tr("關閉", "Close")}</button>
      </div>
      <p className="muted small">
        {isStatic
          ? tr(
              "貼到 agent 的 thread 執行。這是靜態快照，不會跟著 skill 更新；agent 改完後請重新匯出再看結果。",
              "Paste it into an agent thread. This is a static snapshot and will not follow skill edits; export again after the agent is done to see the result.",
            )
          : tr(
              "貼到 agent 的 thread 執行。agent 改了 skill 之後，這個頁面會自己更新；已處理的評論會標成「原文已改」。",
              "Paste it into an agent thread. When the agent edits a skill this page updates by itself; handled notes are marked \"Source changed\".",
            )}
      </p>
      <textarea readOnly value={prompt} aria-label={tr("prompt 全文", "Full prompt")} />
      <div className="row">
        <button
          className="btn primary"
          ref={copyRef}
          onClick={async () => setStatus((await copyText(prompt)) ? { text: tr("已複製完整 prompt", "Copied the full prompt"), ok: true } : { text: tr("複製失敗，請在上面的框裡手動全選複製", "Copy failed; select all in the box above and copy by hand"), ok: false })}
        >
          {tr("複製完整 prompt", "Copy full prompt")}
        </button>
        {!isStatic && (
          <button
            className="btn"
            onClick={async () => {
              const p = await save();
              if (!p) return setStatus({ text: tr("存檔失敗，改用「複製完整 prompt」", "Could not save; use \"Copy full prompt\" instead"), ok: false });
              const short = tr(`請依照 \`${p}\` 裡的評論修改 estack 的 skill。`, `Change the estack skills as the notes in \`${p}\` ask.`);
              setStatus(
                (await copyText(short))
                  ? { text: tr(`已存成 ${p}，並複製短 prompt`, `Saved as ${p} and copied a short prompt`), ok: true }
                  : { text: tr(`已存成 ${p}，但複製失敗`, `Saved as ${p}, but the copy failed`), ok: false },
              );
            }}
          >
            {tr("存檔並複製短 prompt", "Save and copy a short prompt")}
          </button>
        )}
        <span className={`toast ${status && !status.ok ? "bad" : ""}`} role="status">{status?.text}</span>
      </div>
    </dialog>
  );
}
