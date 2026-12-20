import { arch, flow, relation, table } from "./build";
import { EMPTY_GRAPH, type Graph } from "./schema";

export const TEMPLATES = ["BLANK", "ARCHITECTURE", "ERD"] as const;
export type TemplateType = (typeof TEMPLATES)[number];

export const TEMPLATE_INFO: Record<TemplateType, { label: string; summary: string }> = {
  BLANK: { label: "Kosong", summary: "Kanvas kosong. Mulai dari nol." },
  ARCHITECTURE: { label: "Arsitektur sistem", summary: "Client, API gateway, satu service, PostgreSQL, dan Redis yang sudah terhubung." },
  ERD: { label: "ERD", summary: "Tabel users dan posts dengan relasi satu-ke-banyak." },
};

function architectureStarter(): Graph {
  const nodes = [
    arch("client", "CLIENT", "Web Client", 0, 120, "Aplikasi Next.js di browser.", ["Next.js"]),
    arch("gateway", "API_GATEWAY", "API Gateway", 300, 120, "Autentikasi dan rate limit.", ["Nginx"]),
    arch("service", "MICROSERVICE", "Core Service", 600, 120, "Logika bisnis utama.", ["Node.js"]),
    arch("db", "POSTGRES_DB", "PostgreSQL", 900, 40, "Data utama.", ["PostgreSQL 17"]),
    arch("cache", "REDIS_CACHE", "Redis Cache", 900, 220, "Cache baca dan sesi.", ["Redis 7"]),
  ];
  return {
    nodes,
    edges: [flow("client", "gateway", "HTTPS"), flow("gateway", "service", "REST"), flow("service", "db", "SQL"), flow("service", "cache", "GET/SET")],
  };
}

function erdStarter(): Graph {
  const nodes = [
    table("t-users", "users", 0, 0, ["id uuid pk", "email varchar unique notnull", "full_name text notnull", "created_at timestamptz notnull"]),
    table("t-posts", "posts", 380, 0, ["id uuid pk", "author_id uuid fk notnull", "title text notnull", "body text", "published boolean notnull", "created_at timestamptz notnull"]),
  ];
  return { nodes, edges: [relation(nodes, "users.id", "posts.author_id", "1:N")] };
}

export function templateGraph(type: TemplateType): Graph {
  if (type === "ARCHITECTURE") return architectureStarter();
  if (type === "ERD") return erdStarter();
  return EMPTY_GRAPH;
}
