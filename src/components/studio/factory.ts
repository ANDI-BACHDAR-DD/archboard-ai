import { arch, section, sticky, table } from "@/lib/graph/build";
import { toFlowNode, type AppNode } from "@/lib/graph/flow";
import { KIND_STYLE } from "@/lib/graph/kinds";
import type { ArchitectureKind } from "@/lib/graph/schema";

export type PaletteItem =
  | { type: "architecture"; kind: ArchitectureKind }
  | { type: "erdTable" }
  | { type: "sticky" }
  | { type: "section" };

/** The MIME type the palette puts on a drag, so the canvas ignores files and text dropped from elsewhere. */
export const DRAG_TYPE = "application/x-archboard-node";

const newId = () => crypto.randomUUID();

/** A fresh node of the given kind, centred on `at`. Table names stay unique so the board stays valid. */
export function createNode(item: PaletteItem, at: { x: number; y: number }, existing: AppNode[]): AppNode {
  const id = newId();
  switch (item.type) {
    case "architecture":
      return toFlowNode(arch(id, item.kind, KIND_STYLE[item.kind].label, Math.round(at.x - 110), Math.round(at.y - 44)));
    case "erdTable": {
      const names = new Set(existing.flatMap((n) => (n.type === "erdTable" ? [n.data.name] : [])));
      let n = 1;
      while (names.has(n === 1 ? "new_table" : `new_table_${n}`)) n++;
      return toFlowNode(table(id, n === 1 ? "new_table" : `new_table_${n}`, Math.round(at.x - 150), Math.round(at.y - 50), ["id uuid pk", "created_at timestamptz notnull"]));
    }
    case "sticky":
      return toFlowNode(sticky(id, "", Math.round(at.x - 105), Math.round(at.y - 60)));
    case "section":
      return toFlowNode(section(id, "Area baru", "neutral", Math.round(at.x - 300), Math.round(at.y - 200), 600, 400));
  }
}
