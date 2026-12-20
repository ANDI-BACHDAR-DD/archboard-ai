import { getNodesBounds, type Node } from "@xyflow/react";
import { toPng, toSvg } from "html-to-image";

export type ExportFormat = "png" | "png-transparent" | "svg";
export type ExportArea = "all" | "view";

const PADDING = 48;
/** Browsers refuse canvases much larger than this on a side. */
const MAX_SIDE = 8000;

/** Handles and the editor's own controls are not part of the diagram. */
const keep = (el: HTMLElement) =>
  !(el.classList?.contains("react-flow__handle") || el.classList?.contains("react-flow__minimap") || el.classList?.contains("react-flow__controls") || el.classList?.contains("react-flow__panel") || el.classList?.contains("react-flow__resize-control") || el.classList?.contains("export-hide"));

function download(dataUrl: string, filename: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

/**
 * "all" draws the whole diagram at 100% zoom, whatever part is on screen; "view" captures what is visible now.
 * PNGs render at twice the pixel density so they stay sharp in docs and slides.
 */
export async function exportDiagram({ root, nodes, format, area, filename }: { root: HTMLElement; nodes: Node[]; format: ExportFormat; area: ExportArea; filename: string }) {
  const background = format === "png-transparent" ? undefined : "#ffffff";
  const common = { filter: keep, ...(background && { backgroundColor: background }) };

  let target: HTMLElement;
  let options: Parameters<typeof toPng>[1];
  if (area === "view") {
    target = root;
    options = { ...common, pixelRatio: 2 };
  } else {
    const viewport = root.querySelector<HTMLElement>(".react-flow__viewport");
    if (!viewport || !nodes.length) throw new Error("Board masih kosong.");
    const bounds = getNodesBounds(nodes);
    const width = Math.ceil(bounds.width + PADDING * 2);
    const height = Math.ceil(bounds.height + PADDING * 2);
    target = viewport;
    options = {
      ...common,
      width,
      height,
      pixelRatio: Math.min(2, MAX_SIDE / Math.max(width, height)),
      style: { width: `${width}px`, height: `${height}px`, transform: `translate(${PADDING - bounds.x}px, ${PADDING - bounds.y}px) scale(1)` },
    };
  }

  const url = format === "svg" ? await toSvg(target, options) : await toPng(target, options);
  download(url, `${filename}.${format === "svg" ? "svg" : "png"}`);
}

/** A file name from a board title: lowercase, dashes, no characters that break downloads. */
export const fileNameFor = (title: string) =>
  title.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").slice(0, 60) || "archboard";
