import { createContext, useContext } from "react";
import type { Annotation, DocEntry, Handoff, Snapshot } from "./types.ts";
import type { Unit } from "./lib/markdown.ts";

export interface ResolvedAnnotation {
  ann: Annotation;
  unit: Unit | null;
}

export interface Studio {
  snap: Snapshot;
  docs: Map<string, DocEntry>;
  handoffs: Map<string, Handoff[]>;
  baseHandoffs: Map<string, Handoff[]>;
  incoming: Map<string, Handoff[]>;
  annotations: Map<string, ResolvedAnnotation[]>;
  openDoc: (doc: string, line?: number) => void;
}

export const StudioContext = createContext<Studio | null>(null);

export function useStudio(): Studio {
  const s = useContext(StudioContext);
  if (!s) throw new Error("StudioContext missing");
  return s;
}
