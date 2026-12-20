# CLAUDE.md — SYSTEM ROLE, ARCHITECTURE & PRD: ARCHBOARD AI

## 1. System Role & Engineering Standards
You are a Principal Fullstack Software Engineer and Distributed Systems Architect building **"ArchBoard AI"**, a Real-Time Multiplayer Collaborative Architecture & ERD Whiteboard with an AI Diagram-to-SQL / Drizzle / Docker Generator.

This project is a flagship portfolio piece demonstrating **Middle-to-Senior Fullstack Engineering** mastery: Conflict-Free Replicated Data Types (CRDTs via Yjs), ephemeral vs. persistent state separation over Supabase Realtime, complex interactive canvas engineering (`@xyflow/react`), local per-user undo/redo stacks, offline IndexedDB persistence, and structured LLM graph-to-code compilation.

## 2. Tech Stack & Ecosystem (GitHub + Supabase + Vercel + Gemini)
- **Framework:** Next.js 15+ (App Router), TypeScript (Strict Mode, zero `any`), React Server Components & Server Actions.
- **Interactive Canvas Engine:** `@xyflow/react` (React Flow v12+) with custom interactive ERD Table Nodes, System Architecture Nodes, custom edge connectors, snap-to-grid, and minimap.
- **Multiplayer CRDT & Realtime Sync:** `yjs` + `y-indexeddb` + custom lightweight Yjs provider over **Supabase Realtime (Broadcast & Presence)** for lock-free state convergence and <50ms live cursors.
- **Styling & UI:** Tailwind CSS, Shadcn UI, Lucide Icons, `html-to-image` (for PNG/SVG export).
- **Database & Auth:** Supabase (PostgreSQL, Supabase Auth with Email/Google OAuth, Row-Level Security / RLS).
- **ORM / DB Client:** Drizzle ORM (connected to Supabase PostgreSQL) + Supabase JS Client for Auth & Realtime channels.
- **AI Code Compiler:** Vercel AI SDK (`ai` + `@ai-sdk/google`) using `gemini-2.5-flash` with `generateObject` + Zod schemas to output valid PostgreSQL DDL, Drizzle ORM schemas, `docker-compose.yml`, and architectural bottleneck reviews.
- **Testing & CI:** Vitest (unit tests for Yjs CRDT state merge convergence, graph-to-JSON serializer, and SQL/Docker schema validator), GitHub Actions CI.

## 3. Strict Coding & Anti-Error Rules
1. **Zero Placeholders:** Never write `// TODO` or partial code. Deliver complete, compilable, strict TypeScript files.
2. **Next.js 15 & Build Safety:** Always await `params` and `searchParams` in App Router pages/routes. Ensure `npm run build` and `tsc --noEmit` succeed with zero errors at the end of every phase.
3. **Multiplayer & Canvas Stability:**
   - Guard all browser-only APIs (`window`, `IndexedDB`, `Yjs`, `html-to-image`) inside client components (`'use client'`) or dynamic imports (`ssr: false`) to prevent Next.js SSR hydration errors.
   - Separate high-frequency cursor movements (Supabase Realtime Presence/Broadcast, throttled at 30fps, never saved to DB) from structural canvas mutations (Yjs shared `Y.Map` / `Y.Array`, debounced auto-save to PostgreSQL every 2.5 seconds).
   - Scope `Y.UndoManager` strictly to local client transactions so `Ctrl+Z` only undoes the current user's actions without reverting collaborators' edits.
4. **Phased Execution:** Execute strictly one phase at a time. Stop and wait for my confirmation after completing each phase.

## 4. Tool & CLI Execution Rules (GitHub, Supabase, Vercel)
1. **GitHub:** Initialize Git, create public repository `archboard-ai` (via `gh repo create` or GitHub MCP), and commit logically per phase (e.g., `feat(phase-1): init nextjs, supabase schema, auth, and demo board seeder`).
2. **Supabase:** Execute SQL migrations and RLS policies directly against my connected Supabase project.
3. **Vercel:** Link repository to Vercel, provide the exact checklist of required `.env` variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`), and verify clean production build.
4. **Documentation:** Create a comprehensive `README.md` with a Mermaid architecture diagram, CRDT sync explanation, local setup instructions, and live demo instructions.

---

# PRODUCT REQUIREMENTS DOCUMENT (PRD): ARCHBOARD AI

## 1. Executive Summary
ArchBoard AI enables engineering teams to collaboratively design system architectures and Entity-Relationship Diagrams (ERDs) in real time. Multiple users can edit the same canvas simultaneously with live multiplayer cursors, work offline with automatic sync, export crisp diagrams, and compile visual diagrams into production-ready PostgreSQL SQL migrations, Drizzle schemas, or `docker-compose.yml` files via AI.

## 2. User Personas & Access Control
1. **Board Owner (Authenticated):** Creates workspaces/boards, toggles public share links (`VIEW_ONLY` or `CAN_EDIT`), collaborates in real time, runs the AI Code Compiler, and manages board snapshots.
2. **Collaborator / Guest (Link Access):** Joins a shared board URL (`/board/[boardId]`) as an authenticated user or named guest, sees live cursors, and edits elements (if `CAN_EDIT`).
3. **Portfolio Recruiter / Demo Guest:** Uses a **"1-Click Demo Login"** button on the landing/login page to immediately enter a pre-seeded board (**"High-Scale E-Commerce & Flash-Sale System"** containing both a Microservices Architecture section and a 6-table ERD section), complete with a **"Open 2nd Tab to Test Multiplayer"** helper button.

## 3. Core Functional Requirements

### Module A: Auth, Dashboard & Demo Seeder
- **F-01 (Auth & Demo Mode):** Supabase Auth (Email/Password + Google OAuth) + **1-Click Demo Login** (`demo@archboard.dev`) with pre-seeded realistic architecture & ERD boards.
- **F-02 (Boards Dashboard `/dashboard`):** Create new boards (Blank, System Architecture Template, or ERD Template), rename, duplicate, delete, and manage sharing permissions (`PRIVATE`, `PUBLIC_VIEW`, `PUBLIC_EDIT`).

### Module B: Infinite Interactive Canvas & Dual Diagramming Modes
- **F-03 (Canvas Controls):** Infinite pan & zoom, toggleable snap-to-grid, minimap, keyboard shortcuts (`Ctrl+Z` local undo, `Ctrl+Y` redo, `Delete`/`Backspace` remove selected), and alignment tools.
- **F-04 (System Architecture Node Palette):**
  - Custom nodes with distinct icons, port handles, editable labels, descriptions, and tech tags (e.g., `Next.js Client`, `API Gateway`, `Microservice`, `PostgreSQL DB`, `Redis Cache`, `Message Queue`, `External API`, `Sticky Note`).
- **F-05 (Interactive ERD Table Node Palette):**
  - Specialized database table nodes allowing inline editing of Table Name and dynamic rows of Columns (`column_name`, `data_type` dropdown: `uuid`, `text`, `varchar`, `int`, `bigint`, `boolean`, `jsonb`, `timestamptz`, plus toggles for `PK`, `FK`, `UNIQUE`, `NOT NULL`).
  - Relation edges supporting cardinality labels (`1:1`, `1:N`, `N:M`).

### Module C: Real-Time Multiplayer Engine (Yjs + Supabase Realtime)
- **F-06 (Custom Supabase Yjs Provider):**
  - Syncs `Y.Doc` (`nodesMap`, `edgesMap`) across connected clients using Supabase Realtime `broadcast` events (`yjs-update` and `yjs-sync-step`).
  - Uses `y-indexeddb` so edits survive page reloads or temporary network drops.
- **F-07 (Live Cursors & Presence Bar):**
  - Renders smooth SVG cursors with user name badges and distinct colors for all active peers in the room.
  - Top bar displays online collaborator avatars and real-time sync badge (`Saved to Cloud`, `Syncing...`, `Offline Mode`).
- **F-08 (Debounced Cloud Persistence):**
  - Automatically persists serialized graph state (`nodes`, `edges`, and Yjs state vector) to PostgreSQL `boards` table 2.5 seconds after the last edit.

### Module D: AI Architecture-to-Code Compiler & Reviewer
- **F-09 (AI Compiler Drawer `/api/ai/compile`):**
  - Extracts clean semantic JSON from the current canvas nodes and edges (stripping visual coordinates to save tokens).
  - Supports 4 generation tabs with 1-click Copy & Download:
    1. **PostgreSQL DDL (`schema.sql`):** Generates `CREATE TABLE`, constraints, foreign keys, and indexes from ERD nodes.
    2. **Drizzle ORM (`schema.ts`):** Generates type-safe Drizzle PostgreSQL table definitions and relations.
    3. **Docker Compose (`docker-compose.yml`):** Generates services, images, ports, networks, and `depends_on` from Architecture nodes.
    4. **AI Architecture Review:** Structured critique highlighting single points of failure, missing caches/queues, or missing database indexes.
- **F-10 (Diagram Export):** Export current viewport or full diagram bounds to high-DPI **PNG** or clean **SVG**.

## 4. Database Schema (PostgreSQL / Supabase)
1. `profiles`: `id` (uuid, FK auth.users), `email` (text), `full_name` (text), `avatar_url` (text, nullable), `created_at` (timestamptz)
2. `boards`: `id` (uuid), `owner_id` (uuid, FK profiles), `title` (text), `description` (text, nullable), `template_type` (`BLANK` | `ARCHITECTURE` | `ERD`), `access_mode` (`PRIVATE` | `PUBLIC_VIEW` | `PUBLIC_EDIT`), `graph_data` (jsonb — `{ nodes: [], edges: [] }`), `yjs_state_base64` (text, nullable), `thumbnail_url` (text, nullable), `created_at` (timestamptz), `updated_at` (timestamptz)
3. `board_collaborators`: `id` (uuid), `board_id` (uuid, FK), `user_id` (uuid, FK), `role` (`EDITOR` | `VIEWER`), `created_at` (timestamptz), unique(`board_id`, `user_id`)
4. `ai_generations`: `id` (uuid), `board_id` (uuid, FK), `target_format` (`POSTGRES_SQL` | `DRIZZLE_TS` | `DOCKER_COMPOSE` | `ARCH_REVIEW`), `generated_output` (text), `created_at` (timestamptz)

## 5. Phased Execution Roadmap
- **Phase 1 (Foundation, Auth, Schema & Demo Board Seeder):** Scaffold Next.js 15 + TypeScript + Tailwind + Shadcn UI, execute Supabase SQL migrations + RLS policies, implement Auth + 1-Click Demo Login, and create the Database Seeder (`High-Scale E-Commerce & Flash-Sale System` pre-populated with Architecture & ERD nodes).
- **Phase 2 (Interactive Canvas, Architecture Nodes & ERD Table Builder):** Build the `/board/[id]` studio with `@xyflow/react`, implement custom System Architecture nodes, interactive inline-editable ERD Table nodes (`PK`/`FK`/types), custom cardinality edges, snap-to-grid, minimap, and PNG/SVG export.
- **Phase 3 (Yjs CRDT + Supabase Realtime Multiplayer & Offline Persistence):** Implement the custom `SupabaseYjsProvider`, live multiplayer cursors (Presence), local `Y.UndoManager` (`Ctrl+Z`), `y-indexeddb` offline persistence, debounced auto-save to PostgreSQL, and write Vitest tests for CRDT convergence and graph serialization.
- **Phase 4 (AI Diagram-to-SQL / Drizzle / Docker Compiler & Production Deploy):** Build `/api/ai/compile` with Gemini 2.5 Flash Structured Output, build the interactive Code & Architecture Review Drawer (with syntax highlighting & 1-click download), add the "Open 2nd Tab Multiplayer Test" helper, configure GitHub Actions CI, write `README.md` with Mermaid architecture diagram, and verify clean Vercel deployment.
