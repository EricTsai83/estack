import { ArrowLeft, ArrowUpRight, BookOpen, ChevronRight, MessageSquarePlus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStudio } from "../context.ts";
import { parseBlocks, sectionRange } from "../lib/markdown.ts";
import { readSelection, type Quote, type Float } from "../lib/selection.ts";
import type { Handoff } from "../types.ts";
import { DocBody } from "./DocBody.tsx";
import { useDocumentTranslation } from "./ReadingTranslation.tsx";

interface Frame {
  handoff: Handoff;
  scroll: number;
  link?: number;
}

interface Props {
  first: Handoff;
  onClose: () => void;
  onQuote: (q: Quote) => void;
}

/** One scroll container for the whole trail. Following a link never inserts a document into its caller. */
export function SkillPreview({ first, onClose, onQuote }: Props) {
  const studio = useStudio();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [trail, setTrail] = useState<Frame[]>([{ handoff: first, scroll: 0 }]);
  const [selection, setSelection] = useState<Float | null>(null);
  const frame = trail[trail.length - 1];
  const { target, section, from, line } = frame.handoff;
  const doc = studio.docs.get(target);
  const origin = studio.docs.get(first.from)?.title ?? first.from;
  const previous = studio.docs.get(from)?.title ?? from;
  const { menu, progress, translation } = useDocumentTranslation(target, doc?.text ?? "");
  const close = () => {
    dialog.current?.close();
    onClose();
  };
  const back = () => {
    if (trail.length === 1) close();
    else setTrail(trail.slice(0, -1));
  };

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const dismiss = () => {
      el.close();
      onClose();
    };
    window.addEventListener("popstate", dismiss);
    return () => {
      window.removeEventListener("popstate", dismiss);
      el.close();
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const el = body.current!;
    setSelection(null);
    el.scrollTop = frame.scroll;
    const link = frame.link === undefined ? null : el.querySelectorAll<HTMLElement>(".preview-link")[frame.link];
    (link ?? el).focus({ preventScroll: true });
  }, [frame]);

  useEffect(() => {
    const update = () => setSelection(body.current ? readSelection(body.current, studio) : null);
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [studio]);

  const follow = (handoff: Handoff) => {
    const el = body.current!;
    const link = [...el.querySelectorAll(".preview-link")].indexOf(document.activeElement!);
    const saved = { ...frame, scroll: el.scrollTop, link };
    setTrail([...trail.slice(0, -1), saved, { handoff, scroll: 0 }]);
  };
  const open = () => {
    const start = doc && section ? sectionRange(parseBlocks(doc.text), section)?.[0] : undefined;
    close();
    studio.openDoc(target, start);
  };
  const comment = () => {
    if (!selection?.ok) return;
    close();
    onQuote(selection.q);
  };
  return (
    <dialog
      ref={dialog}
      className="skill-preview"
      aria-label={`Preview ${doc?.title ?? target}`}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || (e.target as Element).closest("select, input")) return;
        if (e.key.toLowerCase() === "c" && body.current) {
          const current = document.activeElement?.closest<HTMLElement>(".unit");
          const sel = window.getSelection();
          if (sel?.isCollapsed && current && body.current.contains(current)) sel.selectAllChildren(current);
          const now = readSelection(body.current, studio);
          if (now?.ok) {
            e.preventDefault();
            close();
            onQuote(now.q);
          }
        }
        if (e.key === "j" || e.key === "k") {
          const passages = [...body.current!.querySelectorAll<HTMLElement>("[data-start]")];
          const current = passages.indexOf(document.activeElement as HTMLElement);
          const next =
            current < 0
              ? passages.find((p) => p.getBoundingClientRect().top >= body.current!.getBoundingClientRect().top)
              : passages[current + (e.key === "j" ? 1 : -1)];
          if (next) {
            e.preventDefault();
            next.focus({ preventScroll: true });
            next.scrollIntoView({ block: "nearest" });
          }
        }
      }}
    >
      <div className="preview-frame">
        <header>
          <div className="preview-heading">
            <BookOpen size={16} />
            <span>Preview</span>
            <div className="sp" />
            {menu}
            <button className="icon-btn" aria-label="Close preview" title="Close preview (Esc)" onClick={close}>
              <X size={18} />
            </button>
          </div>
          <div className="preview-route">
            <span>
              {previous} · L{line}
            </span>
            <ChevronRight size={14} />
            <strong>
              {doc?.title ?? target}
              {section && " § " + section}
            </strong>
          </div>
          {progress}
        </header>
        <div className="preview-scroll" ref={body} tabIndex={0} role="region" aria-label="Skill content">
          <DocBody
            key={target + ":" + section}
            docKey={target}
            section={section}
            top={false}
            onPreview={follow}
            translation={translation}
          />
          {trail.length > 1 && (
            <button className="btn end-preview" onClick={close}>
              Return to {origin}
            </button>
          )}
        </div>
        <footer>
          <button className="btn preview-back" onClick={back}>
            <ArrowLeft size={15} />
            <span>
              {trail.length > 1 ? "Back to" : "Return to"} {previous}
            </span>
          </button>
          {selection ? (
            <button
              className="btn primary"
              disabled={!selection.ok}
              title={selection.ok ? "Comment on selection" : selection.reason}
              onMouseDown={(e) => e.preventDefault()}
              onClick={comment}
            >
              <MessageSquarePlus size={15} />
              {selection.ok ? "Comment" : "Select less text"}
            </button>
          ) : (
            <button className="btn primary" onClick={open}>
              Open {doc?.kind === "station" ? "station" : "skill"}
              <ArrowUpRight size={15} />
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
