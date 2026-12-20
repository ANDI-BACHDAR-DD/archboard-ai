import type { ArchitectureKind } from "./schema";

/** How each component kind is named and coloured, everywhere it is drawn. */
export const KIND_STYLE: Record<ArchitectureKind, { label: string; color: string }> = {
  CLIENT: { label: "Client", color: "#1c64d9" },
  API_GATEWAY: { label: "API Gateway", color: "#7048e8" },
  MICROSERVICE: { label: "Microservice", color: "#0b6b53" },
  POSTGRES_DB: { label: "PostgreSQL", color: "#2f5f8a" },
  REDIS_CACHE: { label: "Redis Cache", color: "#c92a2a" },
  MESSAGE_QUEUE: { label: "Message Queue", color: "#b26a00" },
  EXTERNAL_API: { label: "External API", color: "#566270" },
  WORKER: { label: "Worker", color: "#0f8a7e" },
};

export const NOTE_FILL = { yellow: "#fff1a8", pink: "#ffd6e2", blue: "#d6e7ff", green: "#d4f2e3" } as const;
export const SECTION_FILL = { architecture: "#f4f7ff", erd: "#f2faf6", neutral: "#f6f7f8" } as const;
