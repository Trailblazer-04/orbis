import { z } from "zod";
import type { Database } from "@/types/database";

export const insightActionIdSchema = z.uuid();
export const insightDecisionSchema = z.enum(["approved", "rejected"]);

export type InsightReport =
  Database["public"]["Tables"]["business_insight_reports"]["Row"];
export type BusinessInsight =
  Database["public"]["Tables"]["business_insights"]["Row"];
export type BusinessInsightAction =
  Database["public"]["Tables"]["business_insight_actions"]["Row"];
export type InsightDecision = z.infer<typeof insightDecisionSchema>;

export type InsightActionResult =
  | {
      success: true;
      message: string;
      reportId?: string;
      provider?: "gemini" | "groq" | "rules";
    }
  | { success: false; message: string };
