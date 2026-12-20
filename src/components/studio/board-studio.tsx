"use client";

import "@xyflow/react/dist/style.css";
import {
  Background, BackgroundVariant, ConnectionMode, Controls, MiniMap, Panel, ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow,
  type Connection, type EdgeTypes, type IsValidConnection, type NodeTypes,
} from "@xyflow/react";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical,
  AlignVerticalSpaceAround, ArrowLeft, Download, Magnet, PanelLeft, Redo2, Undo2, Users,
} from "lucide-react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { ACCESS_INFO, ROLE_LABEL } from "@/lib/access";
import type { ViewerRole } from "@/lib/boards";
import type { AccessMode } from "@/lib/db/schema";
import { alignNodes, planConnection, type AlignMode, type AppEdge, type AppNode } from "@/lib/graph/flow";
import { KIND_STYLE, NOTE_FILL } from "@/lib/graph/kinds";
import type { Graph } from "@/lib/graph/schema";
import { cn } from "@/lib/utils";
import { StudioProvider } from "./context";
import { FlowEdgeView } from "./edges/flow-edge";
import { RelationEdgeView } from "./edges/relation-edge";
import { exportDiagram, fileNameFor, type ExportArea, type ExportFormat } from "./export";
import { createNode, DRAG_TYPE, type PaletteItem } from "./factory";
import { Inspector } from "./inspector";
import { ArchitectureNodeView } from "./nodes/architecture-node";
import { SectionNodeView } from "./nodes/section-node";
import { StickyNodeView } from "./nodes/sticky-node";
import { TableNodeView } from "./nodes/table-node";
import { Palette } from "./palette";
import { useBoardDoc, useBoardRoom, useBoardSync, useCollaborativeGraph, useLocalUndo } from "./collab";
import { CompilerDrawer } from "./compiler-drawer";
import { PeerLayer, PresenceBar, SyncBadge } from "./presence";

// Defined once, outside the component: React Flow remounts every node when these objects change identity.
const nodeTypes: NodeTypes = { architecture: ArchitectureNodeView, erdTable: TableNodeView, sticky: StickyNodeView, section: SectionNodeView };
const edgeTypes: EdgeTypes = { flow: FlowEdgeView, relation: RelationEdgeView };
const GRID = 20;

export type StudioBoard = {
  id: string;
  title: string;
  ownerName: string;
  accessMode: AccessMode;
  role: ViewerRole;
  graph: Graph;
  graphValid: boolean;
  yjsState: string | null;
  epoch: string;
};

export default function BoardStudio(props: { board: StudioBoard; signedIn: boolean; viewerName: string }) {
  return (
    <ReactFlowProvider>
      <Studio {...props} />
    </ReactFlowProvider>
  );
}

const ALIGN_TOOLS: { mode: AlignMode; label: string; Icon: typeof AlignStartVertical }[] = [
  { mode: "left", label: "Rata kiri", Icon: AlignStartVertical },
  { mode: "centerX", label: "Rata tengah (horizontal)", Icon: AlignCenterVertical },
  { mode: "right", label: "Rata kanan", Icon: AlignEndVertical },
  { mode: "top", label: "Rata atas", Icon: AlignStartHorizontal },
  { mode: "centerY", label: "Rata tengah (vertikal)", Icon: AlignCenterHorizontal },
  { mode: "bottom", label: "Rata bawah", Icon: AlignEndHorizontal },
  { mode: "distributeX", label: "Sebar merata ke samping", Icon: AlignHorizontalSpaceAround },
  { mode: "distributeY", label: "Sebar merata ke bawah", Icon: AlignVerticalSpaceAround },
];

function Studio({ board, signedIn, viewerName }: { board: StudioBoard; signedIn: boolean; viewerName: string }) {
  // A board whose stored diagram failed validation opens read-only: saving the empty fallback would erase it.
  const editable = (board.role === "OWNER" || board.role === "EDITOR") && board.graphValid && !!board.yjsState;
  const doc = useBoardDoc(board.yjsState, board.graph);
  const { nodes, edges, setNodes, setEdges, onNodesChange, onEdgesChange } = useCollaborativeGraph(doc, editable);
  const history = useLocalUndo(doc, editable);
  // Live updates need the stored CRDT state to start from; a board without one is shown as saved.
  const sync = useBoardSync({ doc, boardId: board.id, epoch: board.epoch, editable, live: !!board.yjsState });
  const room = useBoardRoom({ boardId: board.id, name: viewerName, editor: editable, enabled: signedIn && !!board.yjsState });
  const [snap, setSnap] = useState(true);
  // Open beside the canvas on wide screens; on phones it would cover the board, so it starts closed there.
  const [paletteOpen, setPaletteOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 768px)").matches);
  const [exportError, setExportError] = useState<string | null>(null);
  const [tabHint, setTabHint] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, deleteElements, fitView } = useReactFlow<AppNode, AppEdge>();
  // Fit once every node has been measured. Fitting earlier frames only the nodes with a fixed size (the sections).
  const measured = useNodesInitialized();
  const fitted = useRef(false);
  useEffect(() => {
    if (!measured || fitted.current) return;
    fitted.current = true;
    void fitView({ padding: "48px" });
  }, [measured, fitView]);
  const studio = useMemo(() => ({ editable, setNodes, setEdges }), [editable, setNodes, setEdges]);

  const selectedNodes = nodes.filter((n) => n.selected);
  const selectedEdges = edges.filter((e) => e.selected);
  const single = selectedNodes.length + selectedEdges.length === 1;

  const isValidConnection: IsValidConnection<AppEdge> = useCallback(
    (c) => planConnection({ source: c.source, target: c.target, sourceHandle: c.sourceHandle ?? null, targetHandle: c.targetHandle ?? null }, nodes, edges) !== null,
    [nodes, edges],
  );

  const onConnect = useCallback((connection: Connection) => {
    const plan = planConnection(connection, nodes, edges);
    if (!plan) return;
    setEdges((list) => [...list, plan.edge]);
    if (plan.kind === "relation") {
      // The column that now holds a reference is a foreign key.
      const { tableId, columnId } = plan.foreignKey;
      setNodes((list) => list.map((n) => (n.id === tableId && n.type === "erdTable"
        ? { ...n, data: { ...n.data, columns: n.data.columns.map((c) => (c.id === columnId ? { ...c, fk: true } : c)) } }
        : n)));
    }
  }, [nodes, edges, setEdges, setNodes]);

  const place = useCallback((item: PaletteItem, at: { x: number; y: number }) => {
    const point = snap ? { x: Math.round(at.x / GRID) * GRID, y: Math.round(at.y / GRID) * GRID } : at;
    setNodes((list) => [...list.map((n) => ({ ...n, selected: false })), { ...createNode(item, point, list), selected: true }]);
  }, [setNodes, snap]);

  const addAtCenter = (item: PaletteItem) => {
    const rect = canvas.current?.getBoundingClientRect();
    if (!rect) return;
    place(item, screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }));
  };

  const onDrop = (event: DragEvent) => {
    const raw = event.dataTransfer.getData(DRAG_TYPE);
    if (!raw || !editable) return;
    event.preventDefault();
    try {
      place(JSON.parse(raw) as PaletteItem, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
    } catch {
      // Not something the palette dragged.
    }
  };

  const align = (mode: AlignMode) => {
    const moved = alignNodes(selectedNodes, mode);
    setNodes((list) => list.map((n) => (moved.has(n.id) ? { ...n, position: moved.get(n.id)! } : n)));
  };

  const runExport = async (format: ExportFormat, area: ExportArea) => {
    setExportError(null);
    const root = canvas.current?.querySelector<HTMLElement>(".react-flow");
    if (!root) return;
    try {
      await exportDiagram({ root, nodes, format, area, filename: fileNameFor(board.title) });
    } catch (error) {
      setExportError(error instanceof Error && error.message === "Board masih kosong." ? error.message : "Ekspor gagal. Coba lagi, atau pakai format lain.");
    }
  };

  const minimapColor = (n: AppNode) =>
    n.type === "architecture" ? KIND_STYLE[n.data.kind].color : n.type === "erdTable" ? "#17212b" : n.type === "sticky" ? NOTE_FILL[n.data.color] : "#e2e8ec";

  return (
    <StudioProvider value={studio}>
      <div className="flex h-dvh flex-col">
        <header className="z-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-paper px-4 py-2.5">
          <Logo href={signedIn ? "/dashboard" : "/"} className="text-lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold">{board.title}</h1>
            <p className="truncate text-sm text-muted">Milik {board.ownerName}. {ACCESS_INFO[board.accessMode].label}. Kamu: {ROLE_LABEL[board.role]}.</p>
          </div>
          {editable && <SyncBadge status={sync.status} onRetry={sync.retry} />}
          {signedIn && <PresenceBar me={room.me} peers={room.peers} />}
          <div className="flex items-center gap-1.5">
            {editable && (
              <>
                <Button variant="ghost" size="icon" aria-label="Urungkan (Ctrl+Z)" title="Urungkan perubahanmu (Ctrl+Z)" disabled={!history.canUndo} onClick={history.undo}><Undo2 aria-hidden /></Button>
                <Button variant="ghost" size="icon" aria-label="Ulangi (Ctrl+Y)" title="Ulangi (Ctrl+Y)" disabled={!history.canRedo} onClick={history.redo}><Redo2 aria-hidden /></Button>
              </>
            )}
            {editable && (
              <Button variant="ghost" size="icon" aria-label="Tampilkan palet" aria-pressed={paletteOpen} onClick={() => setPaletteOpen((v) => !v)} className={cn(paletteOpen && "bg-board")}>
                <PanelLeft aria-hidden />
              </Button>
            )}
            <Button variant="ghost" size="sm" aria-pressed={snap} onClick={() => setSnap((v) => !v)} className={cn(snap && "bg-board")} title="Tempel ke grid 20 px">
              <Magnet aria-hidden /><span className="hidden md:inline">Grid</span>
            </Button>
            <ExportMenu onExport={runExport} />
            {editable && <CompilerDrawer boardId={board.id} boardTitle={board.title} nodes={nodes} edges={edges} />}
            {signedIn && editable && <SecondTabButton onOpen={() => setTabHint(true)} />}
            {signedIn
              ? <Button asChild size="sm" variant="outline"><Link href="/dashboard"><ArrowLeft aria-hidden /><span className="hidden sm:inline">Dashboard</span></Link></Button>
              : <Button asChild size="sm"><Link href={`/login?next=${encodeURIComponent(`/board/${board.id}`)}`}>Masuk</Link></Button>}
          </div>
        </header>

        {tabHint && (
          <p role="status" className="flex items-center gap-3 bg-marker-soft px-4 py-2 text-sm text-marker-dark">
            <span className="min-w-0 flex-1">Tab baru sudah terbuka. Pindahkan atau ubah sesuatu di salah satu tab, lalu lihat hasilnya muncul di tab yang lain. Kamu akan tampil sebagai dua orang di bilah kehadiran.</span>
            <button type="button" className="font-semibold underline underline-offset-4" onClick={() => setTabHint(false)}>Tutup</button>
          </p>
        )}
        {!board.graphValid && <p role="alert" className="bg-fail-soft px-4 py-2 text-sm text-fail">Isi board ini rusak dan tidak bisa ditampilkan. Board dibuka dalam mode baca supaya isinya tidak tertimpa.</p>}
        {board.graphValid && !editable && (
          <p className="bg-marker-soft px-4 py-2 text-sm text-marker-dark">
            {board.role === "GUEST_EDIT" ? "Masuk untuk ikut mengedit board ini." : "Kamu hanya bisa melihat board ini."} Klik elemen untuk melihat detailnya.
          </p>
        )}
        {exportError && <p role="alert" className="bg-fail-soft px-4 py-2 text-sm text-fail">{exportError}</p>}

        <div className="relative flex min-h-0 flex-1">
          {editable && paletteOpen && (
            <div className="w-56 shrink-0 overflow-y-auto border-r bg-paper p-2 max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:shadow-xl">
              <Palette onAdd={(item) => { addAtCenter(item); if (window.matchMedia("(max-width: 767px)").matches) setPaletteOpen(false); }} />
            </div>
          )}
          <div
            ref={canvas}
            className="relative min-w-0 flex-1"
            onPointerMove={(e) => room.room?.moveCursor(screenToFlowPosition({ x: e.clientX, y: e.clientY }), selectedNodes.map((n) => n.id))}
            onPointerLeave={() => room.room?.moveCursor(null, [])}
            onDragOver={(e) => { if (editable && e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDrop={onDrop}>
            <ReactFlow<AppNode, AppEdge>
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              isValidConnection={isValidConnection}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              connectionMode={ConnectionMode.Loose}
              snapToGrid={snap}
              snapGrid={[GRID, GRID]}
              minZoom={0.1}
              maxZoom={2.5}
              nodesDraggable={editable}
              nodesConnectable={editable}
              elementsSelectable
              deleteKeyCode={editable ? ["Backspace", "Delete"] : null}
              multiSelectionKeyCode={["Meta", "Control", "Shift"]}
              connectionLineStyle={{ stroke: "#1c64d9", strokeWidth: 2 }}
            >
              <Background variant={BackgroundVariant.Dots} gap={GRID} size={1.3} color="#c9d2d9" bgColor="#e7ecef" />
              <MiniMap<AppNode> className="max-md:!hidden" pannable zoomable nodeColor={minimapColor} nodeStrokeWidth={0} maskColor="rgb(231 236 239 / 0.7)" ariaLabel="Peta mini" />
              <Controls showInteractive={false} position="bottom-left" />
              <PeerLayer peers={room.peers} cursors={room.cursors} />
              {editable && selectedNodes.length >= 2 && (
                <Panel position="top-center" className="flex gap-0.5 rounded-lg border bg-paper p-1 shadow-md">
                  {ALIGN_TOOLS.filter((t) => !t.mode.startsWith("distribute") || selectedNodes.length >= 3).map(({ mode, label, Icon }) => (
                    <Button key={mode} variant="ghost" size="icon" aria-label={label} title={label} onClick={() => align(mode)}><Icon aria-hidden /></Button>
                  ))}
                </Panel>
              )}
            </ReactFlow>
          </div>
          {single && (
            <div className="w-72 shrink-0 overflow-y-auto border-l bg-paper p-4 max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:max-h-[45dvh] max-md:w-auto max-md:border-t max-md:border-l-0 max-md:shadow-xl">
              <Inspector
                node={selectedNodes[0] ?? null}
                edge={selectedEdges[0] ?? null}
                nodes={nodes}
                onDelete={() => void deleteElements({ nodes: selectedNodes, edges: selectedEdges })}
              />
            </div>
          )}
        </div>
      </div>
    </StudioProvider>
  );
}

/** Opens this same board again in a new tab, so one person can watch two collaborators edit it. */
function SecondTabButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Button variant="ghost" size="sm" title="Buka board ini di tab baru untuk menguji multiplayer sendirian"
      onClick={() => { window.open(window.location.href, "_blank", "noopener"); onOpen(); }}>
      <Users aria-hidden /><span className="hidden md:inline">Buka tab ke-2</span>
    </Button>
  );
}

function ExportMenu({ onExport }: { onExport: (format: ExportFormat, area: ExportArea) => void }) {
  const item = "flex cursor-pointer items-center rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-board";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="sm"><Download aria-hidden /><span className="hidden md:inline">Ekspor</span></Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className="z-30 min-w-56 rounded-lg border bg-paper p-1 shadow-lg">
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-xs font-semibold text-muted">Seluruh diagram</DropdownMenu.Label>
          <DropdownMenu.Item className={item} onSelect={() => onExport("png", "all")}>PNG, latar putih</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => onExport("png-transparent", "all")}>PNG, latar transparan</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => onExport("svg", "all")}>SVG</DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-xs font-semibold text-muted">Tampilan sekarang</DropdownMenu.Label>
          <DropdownMenu.Item className={item} onSelect={() => onExport("png", "view")}>PNG, latar putih</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
