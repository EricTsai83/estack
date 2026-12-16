import { createContext, useContext } from "react";
import type { Annotation, DocEntry, Handoff, Snapshot } from "./types.ts";
import type { Hit } from "./lib/markdown.ts";

export interface ResolvedAnnotation {
  ann: Annotation;
  unit: Hit | null;
}

export interface Studio {
  snap: Snapshot;
  docs: Map<string, DocEntry>;
  handoffs: Map<string, Handoff[]>;
  baseHandoffs: Map<string, Handoff[]>;
  incoming: Map<string, Handoff[]>;
  annotations: Map<string, ResolvedAnnotation[]>;
  openDoc: (doc: string, line?: number) => void;
  /** Resolve a phrase in a document to its line, for links that name a passage instead of a line. */
  lineOf: (doc: string, quote: string) => number | undefined;
  /** The passage the open draft is about (as shown: a generated copy keeps its own file and line). */
  drafting: { doc: string; start: number } | null;
}

export const StudioContext = createContext<Studio | null>(null);

export function useStudio(): Studio {
  const s = useContext(StudioContext);
  if (!s) throw new Error("StudioContext missing");
  return s;
}
