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

  /** A static snapshot has nowhere to save to, so the prompt is handed over as a file instead. */
  const download = () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
    const url = URL.createObjectURL(new Blob([prompt], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `estack-studio-request-${stamp}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus({ text: tr(`已下載 ${a.download}`, `Downloaded ${a.download}`), ok: true });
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
              "貼到 estack repo 的 agent thread 執行。這是靜態快照，不會跟著 skill 更新：prompt 裡寫了快照的 commit，agent 會先確認引用的原文還在。改完要看結果，請在本機開 studio，或等改動合併後線上版重新部署。",
              "Paste it into an agent thread in the estack repository. This is a static snapshot and does not follow skill edits: the prompt names the snapshot's commit, so the agent checks each quote is still there first. To see the result, open the studio locally, or wait for the online copy to redeploy once the change is merged.",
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
        {isStatic && (
          <button className="btn" onClick={download}>
            {tr("下載成 .md", "Download as .md")}
          </button>
        )}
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
