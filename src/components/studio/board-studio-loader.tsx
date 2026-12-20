"use client";

import dynamic from "next/dynamic";

/** React Flow measures the DOM and the export uses canvas APIs, so the editor only ever renders in the browser. */
export const BoardStudioLoader = dynamic(() => import("./board-studio"), {
  ssr: false,
  loading: () => <div className="dot-grid grid h-dvh place-items-center text-muted">Membuka board</div>,
});
