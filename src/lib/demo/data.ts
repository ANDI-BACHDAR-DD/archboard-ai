import { arch, flow, relation, section, sticky, table } from "@/lib/graph/build";
import type { Graph, GraphEdge, GraphNode } from "@/lib/graph/schema";
import type { TemplateType } from "@/lib/graph/templates";

export const DEMO_EMAIL = "demo@archboard.dev";
export const DEMO_OWNER = "Tim Platform Demo";

// Fixed ids, so a link to a demo board (and, later, its realtime channel) survives a reset.
export const DEMO_BOARD_IDS = {
  flashSale: "7a1d0c3e-5b2f-4e8a-9c41-0d6e2f8a1001",
  raceGate: "7a1d0c3e-5b2f-4e8a-9c41-0d6e2f8a1002",
} as const;

export type DemoBoard = { id: string; title: string; description: string; templateType: TemplateType; graph: Graph };

/** The board recruiters land on: a flash-sale architecture on the left, its 6-table ERD on the right. */
function flashSale(): Graph {
  const architecture: GraphNode[] = [
    section("sec-arch", "Arsitektur microservices", "architecture", 0, 0, 1500, 900),
    arch("web", "CLIENT", "Storefront Web", 60, 140, "Halaman produk dan checkout flash sale.", ["Next.js", "Vercel"]),
    arch("mobile", "CLIENT", "Aplikasi Mobile", 60, 360, "Notifikasi push saat flash sale dibuka.", ["React Native"]),
    arch("gateway", "API_GATEWAY", "API Gateway", 340, 250, "Verifikasi JWT, rate limit per IP, routing ke service.", ["Kong", "JWT"]),
    arch("auth", "MICROSERVICE", "Auth Service", 640, 60, "Login, refresh token, profil pembeli.", ["Go"]),
    arch("catalog", "MICROSERVICE", "Catalog Service", 640, 210, "Daftar produk dan harga flash sale.", ["Node.js"]),
    arch("order", "MICROSERVICE", "Order Service", 640, 360, "Membuat pesanan dengan idempotency key.", ["Node.js"]),
    arch("inventory", "MICROSERVICE", "Inventory Service", 640, 510, "Memotong stok secara atomik, tanpa overselling.", ["Go"]),
    arch("payment", "MICROSERVICE", "Payment Service", 640, 680, "Membuat transaksi dan menerima webhook.", ["Node.js"]),
    arch("redis", "REDIS_CACHE", "Redis", 960, 210, "Cache katalog dan counter stok (Lua script).", ["Redis 7", "Lua"]),
    arch("postgres", "POSTGRES_DB", "PostgreSQL", 960, 420, "Pesanan, item, dan pembayaran.", ["PostgreSQL 17"]),
    arch("kafka", "MESSAGE_QUEUE", "Event Bus", 960, 640, "order.created, payment.settled.", ["Kafka"]),
    arch("notifier", "WORKER", "Notification Worker", 1240, 500, "Email dan push setelah pembayaran lunas.", ["Node.js"]),
    arch("midtrans", "EXTERNAL_API", "Midtrans", 1240, 720, "QRIS dan virtual account.", ["Snap API"]),
    sticky("note-stock", "Saat flash sale, stok dipotong di Redis dulu. PostgreSQL hanya menerima pesanan yang sudah lolos.", 340, 560, "yellow"),
    sticky("note-webhook", "Webhook Midtrans bisa datang dua kali. Simpan transaction_id dengan constraint UNIQUE.", 1200, 60, "pink"),
  ];
  const architectureEdges: GraphEdge[] = [
    flow("web", "gateway", "HTTPS"),
    flow("mobile", "gateway", "HTTPS"),
    flow("gateway", "auth", "verifikasi JWT"),
    flow("gateway", "catalog", "GET /products"),
    flow("gateway", "order", "POST /orders"),
    flow("catalog", "redis", "cache-aside"),
    flow("order", "inventory", "reserve stok"),
    flow("inventory", "redis", "DECR atomik"),
    flow("order", "postgres", "INSERT order"),
    flow("order", "kafka", "order.created"),
    flow("kafka", "payment", "consume"),
    flow("payment", "midtrans", "Snap API"),
    flow("midtrans", "payment", "webhook"),
    flow("payment", "postgres", "UPDATE status"),
    flow("payment", "kafka", "payment.settled"),
    flow("kafka", "notifier", "consume"),
  ];

  const erd: GraphNode[] = [
    section("sec-erd", "ERD pesanan flash sale", "erd", 1620, 0, 1100, 1060),
    table("t-users", "users", 1680, 80, ["id uuid pk", "email varchar unique notnull", "full_name text notnull", "created_at timestamptz notnull"]),
    table("t-orders", "orders", 2030, 80, ["id uuid pk", "user_id uuid fk notnull", "status varchar notnull", "total_idr bigint notnull", "idempotency_key varchar unique notnull", "created_at timestamptz notnull"]),
    table("t-payments", "payments", 2380, 80, ["id uuid pk", "order_id uuid fk unique notnull", "provider varchar notnull", "external_transaction_id varchar unique notnull", "status varchar notnull", "payload jsonb", "paid_at timestamptz"]),
    table("t-products", "products", 1680, 460, ["id uuid pk", "sku varchar unique notnull", "name text notnull", "price_idr bigint notnull", "is_flash_sale boolean notnull", "created_at timestamptz notnull"]),
    table("t-order-items", "order_items", 2030, 460, ["id uuid pk", "order_id uuid fk notnull", "product_id uuid fk notnull", "quantity int notnull", "unit_price_idr bigint notnull"]),
    table("t-inventory", "inventory", 1680, 780, ["product_id uuid pk fk", "available int notnull", "reserved int notnull", "updated_at timestamptz notnull"]),
    sticky("note-money", "Rupiah disimpan sebagai bigint. Tidak ada float untuk uang.", 2380, 460, "green"),
  ];
  const erdEdges: GraphEdge[] = [
    relation(erd, "users.id", "orders.user_id", "1:N"),
    relation(erd, "orders.id", "order_items.order_id", "1:N"),
    relation(erd, "products.id", "order_items.product_id", "1:N"),
    relation(erd, "orders.id", "payments.order_id", "1:1"),
    relation(erd, "products.id", "inventory.product_id", "1:1"),
  ];

  return { nodes: [...architecture, ...erd], edges: [...architectureEdges, ...erdEdges] };
}

/** A second, smaller board: the ticketing flow of the author's RaceGate project. */
function raceGate(): Graph {
  const nodes: GraphNode[] = [
    arch("runner", "CLIENT", "Halaman Event", 0, 160, "Pelari memilih kategori dan mengunci slot.", ["Next.js"]),
    arch("scanner", "CLIENT", "Scanner Offline", 0, 400, "Check-in race pack tanpa internet.", ["IndexedDB", "ES256"]),
    arch("app", "MICROSERVICE", "RaceGate API", 320, 260, "Route handler Next.js di Vercel Functions.", ["Next.js", "Zod"]),
    arch("redis", "REDIS_CACHE", "Upstash Redis", 660, 100, "Lua script: cek dan kurangi slot dalam satu langkah.", ["Upstash", "Lua"]),
    arch("qstash", "MESSAGE_QUEUE", "QStash", 660, 280, "Melepas hold yang tidak dibayar setelah 10 menit.", ["Upstash QStash"]),
    arch("db", "POSTGRES_DB", "Supabase PostgreSQL", 660, 460, "Registrasi, BIB berurutan, RLS.", ["PostgreSQL 17"]),
    arch("midtrans", "EXTERNAL_API", "Midtrans", 980, 280, "Webhook ditandatangani SHA-512.", ["Snap API"]),
  ];
  return {
    nodes,
    edges: [
      flow("runner", "app", "POST /lock"),
      flow("app", "redis", "EVAL lock.lua"),
      flow("app", "qstash", "release +600 dtk"),
      flow("qstash", "app", "callback"),
      flow("app", "db", "INSERT registration"),
      flow("app", "midtrans", "Snap token"),
      flow("midtrans", "app", "webhook"),
      flow("scanner", "app", "sync check-in"),
    ],
  };
}

export function demoBoards(): DemoBoard[] {
  return [
    {
      id: DEMO_BOARD_IDS.flashSale,
      title: "High-Scale E-Commerce & Flash-Sale System",
      description: "Arsitektur microservices untuk flash sale 10.000 request per detik, lengkap dengan ERD 6 tabel pesanannya.",
      templateType: "ARCHITECTURE",
      graph: flashSale(),
    },
    {
      id: DEMO_BOARD_IDS.raceGate,
      title: "RaceGate: alur war tiket",
      description: "Penguncian slot atomik di Redis, pelepasan hold lewat QStash, dan webhook Midtrans yang idempoten.",
      templateType: "ARCHITECTURE",
      graph: raceGate(),
    },
  ];
}
