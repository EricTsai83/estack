import { useEffect, useRef, useState } from "react";
import { copyText, isStatic } from "../lib/store.ts";

export function PromptDialog({ prompt, onClose }: { prompt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<string>("");
  const [savedPath, setSavedPath] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = async (): Promise<string | null> => {
    if (savedPath) return savedPath;
    try {
      const res = await fetch("/api/requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ markdown: prompt }) });
      const { path } = (await res.json()) as { path?: string };
      if (path) setSavedPath(path);
      return path ?? null;
    } catch {
      return null;
    }
  };

  return (
    <dialog ref={ref} className="prompt-dialog" onClose={onClose} onCancel={onClose}>
      <div className="pd-head">
        <b>產生的 prompt</b>
        <span className="sp" />
        <button className="btn" onClick={() => ref.current?.close()}>關閉</button>
      </div>
      <p className="muted small">
        貼到 agent 的 thread 執行。agent 改了 skill 之後，這個頁面會自己更新；已處理的評論會標成「原文已改」。
      </p>
      <textarea readOnly value={prompt} />
      <div className="row">
        <button
          className="btn primary"
          onClick={async () => setStatus((await copyText(prompt)) ? "已複製完整 prompt" : "複製失敗，請手動選取")}
        >
          複製完整 prompt
        </button>
        {!isStatic && (
          <button
            className="btn"
            onClick={async () => {
              const p = await save();
              if (!p) return setStatus("存檔失敗");
              const short = `請依照 \`${p}\` 裡的評論修改 estack 的 skill。`;
              setStatus((await copyText(short)) ? `已存成 ${p}，並複製短 prompt` : `已存成 ${p}`);
            }}
          >
            存檔並複製短 prompt
          </button>
        )}
        <span className="toast" role="status">{status}</span>
      </div>
    </dialog>
  );
}
