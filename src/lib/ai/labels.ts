import type { CompileTarget, Review, ReviewFinding } from "./compile";

export const TARGET_FILE: Record<CompileTarget, string> = {
  POSTGRES_SQL: "schema.sql",
  DRIZZLE_TS: "schema.ts",
  DOCKER_COMPOSE: "docker-compose.yml",
  ARCH_REVIEW: "architecture-review.md",
};

export const SEVERITY_LABEL: Record<ReviewFinding["severity"], string> = { HIGH: "Tinggi", MEDIUM: "Sedang", LOW: "Rendah" };

export const CATEGORY_LABEL: Record<ReviewFinding["category"], string> = {
  SINGLE_POINT_OF_FAILURE: "Titik gagal tunggal",
  MISSING_CACHE: "Cache belum ada",
  MISSING_QUEUE: "Antrean belum ada",
  MISSING_INDEX: "Indeks belum ada",
  SECURITY: "Keamanan",
  SCALABILITY: "Skalabilitas",
  DATA_MODEL: "Model data",
  OTHER: "Lainnya",
};

/** The review as a file someone can keep next to the schema, or paste into a pull request. */
export function reviewToMarkdown(title: string, review: Review): string {
  const lines = [`# Tinjauan arsitektur: ${title}`, "", review.summary];
  if (review.strengths.length > 0) lines.push("", "## Yang sudah baik", "", ...review.strengths.map((s) => `- ${s}`));
  if (review.findings.length > 0) {
    lines.push("", "## Temuan");
    for (const f of review.findings) {
      lines.push("", `### ${f.title}`, "", `**${SEVERITY_LABEL[f.severity]}** · ${CATEGORY_LABEL[f.category]}${f.components.length > 0 ? ` · ${f.components.join(", ")}` : ""}`, "", f.detail, "", `**Saran:** ${f.recommendation}`);
    }
  }
  return lines.join("\n") + "\n";
}
