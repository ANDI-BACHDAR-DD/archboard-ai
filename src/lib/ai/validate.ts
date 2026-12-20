import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { ColumnType } from "@/lib/graph/schema";
import type { SemanticModel, SemanticTable } from "./semantic";

/**
 * The model's answer is checked against the diagram it was given before anyone sees it. Each validator returns a list
 * of problems in plain Indonesian: they are shown to the person as warnings and, on the first try, sent back to the
 * model so it can repair its own answer. None of this executes the code. It only reads it.
 */

// ---------- PostgreSQL ----------

const SQL_TYPES: Record<ColumnType, string[]> = {
  uuid: ["uuid"],
  text: ["text"],
  varchar: ["varchar", "character varying"],
  int: ["integer", "int", "int4", "serial"],
  bigint: ["bigint", "int8", "bigserial"],
  boolean: ["boolean", "bool"],
  jsonb: ["jsonb"],
  timestamptz: ["timestamptz", "timestamp with time zone"],
};

/** The only statements a schema file needs. Anything else (drop, delete, grant, copy ...) is refused outright. */
const SQL_ALLOWED = [
  /^create table\b/, /^create (unique )?index\b/, /^alter table\b/, /^comment on\b/, /^create type\b/,
  /^create extension (if not exists )?("?(pgcrypto|uuid-ossp|citext)"?)\b/,
];

const unquote = (name: string) => name.replace(/^"|"$/g, "").toLowerCase();

/** Removes comments and splits on semicolons that are not inside quotes. */
export function splitSqlStatements(sql: string): string[] {
  const clean = sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
  const statements: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (const char of clean) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') {
      quote = char;
      current += char;
    } else if (char === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

/** Splits on commas that sit at the top level of a parenthesised body, so numeric(10,2) stays whole. */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of body) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

type ParsedTable = {
  columns: Map<string, string>;
  primaryKey: Set<string>;
  references: Map<string, { table: string; column: string }>;
};

const IDENT = String.raw`"?[a-zA-Z_][a-zA-Z0-9_]*"?`;
const REFERENCES = new RegExp(String.raw`references\s+(?:${IDENT}\.)?(${IDENT})\s*\(\s*(${IDENT})\s*\)`, "i");
const columnList = (text: string) => text.split(",").map((c) => unquote(c.trim()));

function parseCreateTable(statement: string): { name: string; table: ParsedTable } | null {
  const head = new RegExp(String.raw`^create\s+table\s+(?:if\s+not\s+exists\s+)?(?:${IDENT}\.)?(${IDENT})\s*\(`, "i").exec(statement);
  if (!head?.[1]) return null;
  const open = head[0].length - 1;
  let depth = 0;
  let close = -1;
  for (let i = open; i < statement.length; i++) {
    if (statement[i] === "(") depth++;
    if (statement[i] === ")" && --depth === 0) {
      close = i;
      break;
    }
  }
  if (close < 0) return null;
  const table: ParsedTable = { columns: new Map(), primaryKey: new Set(), references: new Map() };
  for (const item of splitTopLevel(statement.slice(open + 1, close))) {
    const constraint = /^(?:constraint\s+\S+\s+)?(primary\s+key|foreign\s+key|unique|check|exclude)\b/i.exec(item);
    if (constraint) {
      const kind = constraint[1]!.toLowerCase().replace(/\s+/g, " ");
      if (kind === "primary key") for (const c of columnList(/\(([^)]*)\)/.exec(item)?.[1] ?? "")) table.primaryKey.add(c);
      if (kind === "foreign key") {
        const local = columnList(/foreign\s+key\s*\(([^)]*)\)/i.exec(item)?.[1] ?? "");
        const target = REFERENCES.exec(item);
        if (target?.[1] && target[2] && local[0]) table.references.set(local[0], { table: unquote(target[1]), column: unquote(target[2]) });
      }
      continue;
    }
    const column = new RegExp(String.raw`^(${IDENT})\s+(.+)$`, "s").exec(item);
    if (!column?.[1] || !column[2]) continue;
    const name = unquote(column[1]);
    const rest = column[2];
    const type = rest.split(/\s+(?:not\s+null|null|default|primary|references|unique|check|constraint|generated|collate)\b/i)[0]!
      .replace(/\(.*?\)/g, "").trim().toLowerCase().replace(/\s+/g, " ");
    table.columns.set(name, type);
    if (/\bprimary\s+key\b/i.test(rest)) table.primaryKey.add(name);
    const target = REFERENCES.exec(rest);
    if (target?.[1] && target[2]) table.references.set(name, { table: unquote(target[1]), column: unquote(target[2]) });
  }
  return { name: unquote(head[1]), table };
}

export function validateSql(sql: string, model: SemanticModel["database"]): string[] {
  const problems: string[] = [];
  if (!sql.trim()) return ["SQL kosong."];
  if (/\$\$|\$[a-z_]*\$/i.test(sql)) problems.push("SQL memakai dollar-quoting ($$). Hanya DDL biasa yang diizinkan.");
  const parsed = new Map<string, ParsedTable>();
  const statements = splitSqlStatements(sql);

  for (const statement of statements) {
    const normalized = statement.toLowerCase().replace(/\s+/g, " ");
    if (!SQL_ALLOWED.some((rule) => rule.test(normalized))) {
      problems.push(`Pernyataan tidak diizinkan: "${normalized.slice(0, 40)}". Hanya CREATE TABLE, INDEX, TYPE, EXTENSION, ALTER TABLE dan COMMENT yang boleh.`);
      continue;
    }
    const created = parseCreateTable(statement);
    if (created) parsed.set(created.name, created.table);
  }
  // Constraints added afterwards with ALTER TABLE count the same as inline ones.
  for (const statement of statements) {
    const alter = new RegExp(String.raw`^alter\s+table\s+(?:only\s+)?(?:${IDENT}\.)?(${IDENT})\s+add\s+(.*)$`, "is").exec(statement);
    const table = alter?.[1] ? parsed.get(unquote(alter[1])) : undefined;
    if (!alter?.[2] || !table) continue;
    const body = alter[2];
    const fk = /foreign\s+key\s*\(([^)]*)\)/i.exec(body);
    const target = REFERENCES.exec(body);
    const local = fk?.[1] ? columnList(fk[1])[0] : undefined;
    if (local && target?.[1] && target[2]) table.references.set(local, { table: unquote(target[1]), column: unquote(target[2]) });
    const pk = /primary\s+key\s*\(([^)]*)\)/i.exec(body);
    if (pk?.[1]) for (const c of columnList(pk[1])) table.primaryKey.add(c);
  }

  const expected = new Map(model.tables.map((t) => [t.name, t]));
  for (const [name, table] of expected) {
    const found = parsed.get(name);
    if (!found) {
      problems.push(`Tabel "${name}" tidak dibuat.`);
      continue;
    }
    problems.push(...compareTable(table, found));
  }
  const extras = [...parsed.keys()].filter((name) => !expected.has(name));
  if (extras.length > model.manyToMany.length) {
    problems.push(`Ada tabel yang tidak ada di diagram: ${extras.join(", ")}. Hanya tabel penghubung untuk relasi N:M yang boleh ditambah.`);
  }
  return problems;
}

function compareTable(expected: SemanticTable, found: ParsedTable): string[] {
  const problems: string[] = [];
  for (const column of expected.columns) {
    const actual = found.columns.get(column.name);
    if (actual === undefined) {
      problems.push(`Kolom ${expected.name}.${column.name} tidak ada.`);
      continue;
    }
    if (!SQL_TYPES[column.type].includes(actual)) problems.push(`Kolom ${expected.name}.${column.name} bertipe "${actual}", seharusnya ${column.type}.`);
    if (column.primaryKey && !found.primaryKey.has(column.name)) problems.push(`Kolom ${expected.name}.${column.name} seharusnya primary key.`);
    if (column.references) {
      const reference = found.references.get(column.name);
      if (!reference) problems.push(`Kolom ${expected.name}.${column.name} seharusnya foreign key ke ${column.references.table}(${column.references.column}).`);
      else if (reference.table !== column.references.table || reference.column !== column.references.column) {
        problems.push(`Foreign key ${expected.name}.${column.name} menunjuk ${reference.table}(${reference.column}), seharusnya ${column.references.table}(${column.references.column}).`);
      }
    }
  }
  return problems;
}

// ---------- Drizzle ----------

const DRIZZLE_FUNCTIONS: Record<ColumnType, string[]> = {
  uuid: ["uuid"],
  text: ["text"],
  varchar: ["varchar"],
  int: ["integer", "serial", "smallint"],
  bigint: ["bigint", "bigserial"],
  boolean: ["boolean"],
  jsonb: ["jsonb"],
  timestamptz: ["timestamp"],
};

const DRIZZLE_FORBIDDEN = /process\.env|\brequire\s*\(|\bimport\s*\(|\beval\s*\(|\bfetch\s*\(|child_process|new\s+Function|node:/;

export function validateDrizzle(code: string, model: SemanticModel["database"]): string[] {
  const problems: string[] = [];
  if (!code.trim()) return ["Kode kosong."];
  if (DRIZZLE_FORBIDDEN.test(code)) problems.push("Kode memakai akses di luar skema (env, fetch, require, eval, atau modul node). Skema hanya boleh berisi definisi tabel.");
  for (const match of code.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)) {
    if (match[1] !== "drizzle-orm" && match[1] !== "drizzle-orm/pg-core") problems.push(`Import dari "${match[1]}" tidak diizinkan. Pakai drizzle-orm dan drizzle-orm/pg-core saja.`);
  }
  if (!/from\s+["']drizzle-orm\/pg-core["']/.test(code)) problems.push('Kode harus mengimpor dari "drizzle-orm/pg-core".');

  const starts = [...code.matchAll(/pgTable\(\s*["'`]([a-z_][a-z0-9_]*)["'`]/g)].map((m) => ({ name: m[1]!, index: m.index }));
  for (const table of model.tables) {
    const at = starts.findIndex((s) => s.name === table.name);
    const start = starts[at];
    if (!start) {
      problems.push(`Tabel "${table.name}" tidak didefinisikan dengan pgTable.`);
      continue;
    }
    const block = code.slice(start.index, starts[at + 1]?.index ?? code.length);
    const calls = [...block.matchAll(/\b([a-zA-Z]+)\(\s*["'`]([a-z_][a-z0-9_]*)["'`]/g)];
    for (const column of table.columns) {
      const position = calls.findIndex((c) => c[2] === column.name && c[1] !== "pgTable");
      const call = calls[position];
      if (!call) {
        problems.push(`Kolom ${table.name}.${column.name} tidak didefinisikan.`);
        continue;
      }
      if (!DRIZZLE_FUNCTIONS[column.type].includes(call[1]!)) problems.push(`Kolom ${table.name}.${column.name} memakai ${call[1]}(), seharusnya fungsi untuk ${column.type}.`);
      const segment = block.slice(call.index, calls[position + 1]?.index ?? block.length);
      if (column.type === "timestamptz" && !/withTimezone\s*:\s*true/.test(segment)) problems.push(`Kolom ${table.name}.${column.name} harus memakai { withTimezone: true }.`);
      if (column.primaryKey && !/\.primaryKey\(\)/.test(segment) && !/primaryKey\s*\(\s*\{/.test(block)) problems.push(`Kolom ${table.name}.${column.name} seharusnya primary key.`);
      if (column.references && !/\.references\(/.test(segment) && !/foreignKey\s*\(/.test(block)) problems.push(`Kolom ${table.name}.${column.name} seharusnya foreign key ke ${column.references.table}.`);
    }
  }
  return problems;
}

// ---------- Docker Compose ----------

const nameOrList = z.union([z.array(z.string()), z.record(z.string(), z.unknown())]);
const composeSchema = z.looseObject({
  services: z.record(z.string(), z.looseObject({
    image: z.string().optional(),
    build: z.union([z.string(), z.looseObject({ context: z.string().optional() })]).optional(),
    ports: z.array(z.union([z.string(), z.number(), z.looseObject({})])).optional(),
    depends_on: nameOrList.optional(),
    networks: nameOrList.optional(),
    volumes: z.array(z.union([z.string(), z.looseObject({})])).optional(),
    privileged: z.boolean().optional(),
    network_mode: z.string().optional(),
    pid: z.string().optional(),
    cap_add: z.array(z.string()).optional(),
  })),
  networks: z.record(z.string(), z.unknown()).nullish(),
  volumes: z.record(z.string(), z.unknown()).nullish(),
});

export type ComposeService = { componentId: string; serviceName: string };
export type ComposeSkip = { componentId: string; reason: string };

const names = (value: string[] | Record<string, unknown> | undefined) => (Array.isArray(value) ? value : Object.keys(value ?? {}));

function hostPort(mapping: string | number): string | null {
  if (typeof mapping === "number") return null;
  const parts = mapping.replace(/\/(tcp|udp)$/, "").split(":");
  return parts.length >= 2 ? parts[parts.length - 2]! : null;
}

export function validateCompose(
  yaml: string,
  model: SemanticModel["architecture"],
  mapping: { services: ComposeService[]; skipped: ComposeSkip[] },
): string[] {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = parseYaml(yaml, { uniqueKeys: true });
  } catch (error) {
    return [`YAML tidak valid: ${error instanceof Error ? error.message.split("\n")[0] : "gagal dibaca"}.`];
  }
  const parsed = composeSchema.safeParse(raw);
  if (!parsed.success) return [`Struktur compose tidak valid: ${parsed.error.issues[0]?.path.join(".") || "services"} ${parsed.error.issues[0]?.message ?? ""}`.trim()];
  const compose = parsed.data;
  const services = compose.services;
  if (Object.keys(services).length === 0) return ["Tidak ada service di docker-compose."];

  const hostPorts = new Map<string, string>();
  for (const [name, service] of Object.entries(services)) {
    if (!service.image && !service.build) problems.push(`Service "${name}" tidak punya image atau build.`);
    for (const dependency of names(service.depends_on)) if (!(dependency in services)) problems.push(`Service "${name}" bergantung pada "${dependency}" yang tidak ada.`);
    for (const network of names(service.networks)) if (!(network in (compose.networks ?? {})) && network !== "default") problems.push(`Service "${name}" memakai network "${network}" yang belum didefinisikan.`);
    for (const port of service.ports ?? []) {
      if (typeof port === "object") continue;
      const host = hostPort(port);
      if (!host) continue;
      const owner = hostPorts.get(host);
      if (owner) problems.push(`Port host ${host} dipakai "${owner}" dan "${name}".`);
      else hostPorts.set(host, name);
    }
    for (const volume of service.volumes ?? []) {
      const source = typeof volume === "string" ? volume.split(":")[0]! : "";
      if (/docker\.sock/.test(typeof volume === "string" ? volume : "") || source === "/") problems.push(`Service "${name}" memasang ${source === "/" ? "root host" : "docker.sock"}, yang tidak aman.`);
      else if (source && !/^[./~$]/.test(source) && !(source in (compose.volumes ?? {}))) problems.push(`Service "${name}" memakai volume "${source}" yang belum didefinisikan.`);
    }
    if (service.privileged) problems.push(`Service "${name}" berjalan privileged.`);
    if (service.network_mode === "host") problems.push(`Service "${name}" memakai network_mode host.`);
    if (service.pid === "host") problems.push(`Service "${name}" memakai pid host.`);
    if (service.cap_add?.some((c) => c === "ALL" || c === "SYS_ADMIN")) problems.push(`Service "${name}" menambah capability berbahaya.`);
  }

  const known = new Set(model.components.map((c) => c.id));
  const covered = new Set<string>();
  for (const entry of mapping.services) {
    if (!known.has(entry.componentId)) problems.push(`Pemetaan menyebut komponen ${entry.componentId} yang tidak ada.`);
    else covered.add(entry.componentId);
    if (!(entry.serviceName in services)) problems.push(`Pemetaan menyebut service "${entry.serviceName}" yang tidak ada di YAML.`);
  }
  for (const entry of mapping.skipped) covered.add(entry.componentId);
  for (const component of model.components) {
    if (!covered.has(component.id)) problems.push(`Komponen ${component.id} (${component.name}) tidak punya service dan tidak ditandai dilewati.`);
  }
  return problems;
}
