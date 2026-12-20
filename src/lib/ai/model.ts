import "server-only";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env";
import { DEFAULT_AI_MODEL } from "./compile";

/** The key is read when a request needs it, so every page keeps working on a deploy that has none. */
export function geminiModel(): LanguageModel {
  const apiKey = env().GEMINI_API_KEY;
  if (!apiKey) throw new AppError(503, "AI_DISABLED", "Kompiler AI belum diaktifkan di server ini.");
  return createGoogle({ apiKey })(env().GEMINI_MODEL ?? DEFAULT_AI_MODEL);
}
