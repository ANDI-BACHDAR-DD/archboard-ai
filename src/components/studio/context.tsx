"use client";

import { createContext, useContext, type Dispatch, type SetStateAction } from "react";
import type { AppEdge, AppNode } from "@/lib/graph/flow";

export type StudioContext = {
  /** False for viewers and guests: nodes render as text, nothing can be dragged or typed into. */
  editable: boolean;
  setNodes: Dispatch<SetStateAction<AppNode[]>>;
  setEdges: Dispatch<SetStateAction<AppEdge[]>>;
};

const Context = createContext<StudioContext | null>(null);
export const StudioProvider = Context.Provider;

export function useStudio(): StudioContext {
  const value = useContext(Context);
  if (!value) throw new Error("useStudio must be used inside the board studio");
  return value;
}

/** Changes one node's data, keeping its type: the updater receives and returns that node type's data. */
export function useNodeData<N extends AppNode>(id: string) {
  const { setNodes } = useStudio();
  return (update: (data: N["data"]) => N["data"]) =>
    setNodes((nodes) => nodes.map((n) => (n.id === id ? ({ ...n, data: update(n.data as N["data"]) } as AppNode) : n)));
}
