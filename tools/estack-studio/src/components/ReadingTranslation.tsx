import { Languages } from "lucide-react";
import { useEffect, useState } from "react";
import { Menu } from "../pages/Menu.tsx";
import { isStatic } from "../lib/store.ts";
import { languages, preferredLanguage, useTranslation } from "./Translation.tsx";

function TranslationProgress({ translation, active }: { translation: ReturnType<typeof useTranslation>; active: boolean }) {
  const { limit } = translation;
  if (limit && (!active || translation.completed < translation.total)) {
    const time = new Date(limit.retryAt).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    return (
      <div role="status" className="translation-progress small muted">
        {limit.kind === "daily"
          ? `Daily translation limit reached. Expected to resume ${time}.`
          : `Too many translation requests. Translation paused until ${time}.`}
      </div>
    );
  }
  const { completed, total, waiting, failure, retry } = translation;
  const message = failure
    ? "Translation paused. Untranslated passages remain in English."
    : waiting
      ? "Waiting for the translation service. Resuming automatically."
      : completed === total
        ? "Translation complete"
        : "Translating…";
  return (
    <div className="translation-progress row small muted">
      <progress value={completed} max={total} aria-label="Translation progress" />
      <span role="status">
        {completed} / {total} · {message}
      </span>
      {failure && (
        <button type="button" className="link" onClick={retry}>
          Resume translation
        </button>
      )}
    </div>
  );
}

export function useDocumentTranslation(docKey: string, text: string) {
  const [translatedDoc, setTranslatedDoc] = useState<string | null>(null);
  const translationMode = translatedDoc === docKey;
  const [language, setLanguage] = useState(preferredLanguage);
  const enabled = !isStatic || !!window.__STUDIO_TRANSLATION__;
  const translation = useTranslation(docKey, text, language, translationMode, enabled);
  const canShowSaved = !!translation.limit && translation.completed > 0;
  useEffect(() => {
    if (translationMode && translation.limit && !translation.completed) setTranslatedDoc(null);
  }, [translationMode, translation.limit, translation.completed]);

  const menu = enabled && (
    <Menu
      kind="translate"
      label="Translate document"
      trigger={
        <>
          <Languages size={16} />
          <span>{translationMode ? languages[language] : "Translate"}</span>
        </>
      }
    >
      <label>
        {"Translate into "}
        <select disabled={!!translation.limit} value={language} onChange={(e) => setLanguage(e.target.value as keyof typeof languages)}>
          {Object.entries(languages).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn primary"
        data-dismiss
        disabled={!!translation.limit && !translationMode && !canShowSaved}
        aria-pressed={translationMode}
        onClick={() => setTranslatedDoc(translationMode ? null : docKey)}
      >
        {translationMode
          ? "Show English"
          : canShowSaved
            ? "Show saved translations"
            : translation.limit
              ? "Translation paused"
              : "Translate document"}
      </button>
    </Menu>
  );
  const progress = (translation.limit || (translationMode && translation.total > 0)) && (
    <TranslationProgress translation={translation} active={translationMode} />
  );
  return { menu, progress, translation: translationMode ? translation : undefined };
}
