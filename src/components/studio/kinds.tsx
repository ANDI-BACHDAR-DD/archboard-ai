import { Boxes, Cog, Database, Globe, ListOrdered, MonitorSmartphone, Router, Zap, type LucideIcon } from "lucide-react";
import type { ArchitectureKind } from "@/lib/graph/schema";

export const KIND_ICON: Record<ArchitectureKind, LucideIcon> = {
  CLIENT: MonitorSmartphone,
  API_GATEWAY: Router,
  MICROSERVICE: Boxes,
  POSTGRES_DB: Database,
  REDIS_CACHE: Zap,
  MESSAGE_QUEUE: ListOrdered,
  EXTERNAL_API: Globe,
  WORKER: Cog,
};
