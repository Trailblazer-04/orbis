import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getAssistantAnswer } from "@/lib/assistant/provider";
import type { Database } from "@/types/database";

export const generatedReportSchema = z.object({
  id: z.uuid(),
  business_id: z.uuid(),
  ai_provider: z.enum(["rules", "gemini", "groq"]),
  insight_count: z.number().int().nonnegative(),
  created_at: z.string(),
  insights: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum([
        "low_stock",
        "sales_decline",
        "sales_growth",
        "best_seller",
        "inactive_customers",
        "high_cancellation_rate",
        "top_service",
        "low_demand_service",
        "booking_trend_decline",
        "booking_trend_growth",
        "staff_workload",
        "delayed_engagements",
        "overdue_payments",
        "consulting_revenue_growth",
        "consulting_revenue_decline",
        "consultant_workload",
        "delayed_campaigns",
        "campaign_at_risk",
        "campaign_budget_alert",
        "overdue_campaign_tasks",
        "raw_material_shortage",
        "delayed_production_orders",
        "rising_manufacturing_costs",
        "high_defect_rate",
        "supplier_delivery_delays",
        "production_bottlenecks",
        "material_consumption_spike",
        "restaurant_ingredient_shortage",
        "restaurant_wastage_alert",
        "restaurant_sales_decline",
        "restaurant_sales_growth",
        "restaurant_menu_performance",
        "restaurant_order_patterns",
        "restaurant_repeat_diners",
        "ecommerce_fulfillment_backlog",
        "ecommerce_high_return_rate",
        "ecommerce_low_stock",
        "ecommerce_sales_trend",
        "ecommerce_repeat_buyers",
      ]),
      priority: z.enum(["high", "medium", "positive"]),
      title: z.string(),
      finding: z.string(),
      evidence: z.record(z.string(), z.unknown()),
      recommendation: z.string(),
      action: z.object({
        id: z.uuid(),
        action_type: z.enum([
          "receive_stock",
          "review_inventory",
          "review_orders",
          "review_products",
          "review_customers",
          "review_appointments",
          "review_services",
          "review_team",
          "review_engagements",
          "review_tasks",
          "review_campaigns",
          "review_campaign_tasks",
          "review_production",
          "review_quality_control",
          "review_procurement",
          "review_production_costing",
          "review_workforce_machines",
          "review_bom",
          "review_fulfillment",
          "review_returns",
        ]),
        title: z.string(),
        reason: z.string(),
        status: z.enum(["pending", "approved", "rejected"]),
      }),
    }),
  ),
});

const priorityResponseSchema = z.object({
  priorityOrder: z.array(z.number().int().nonnegative()),
});

export type GeneratedReport = z.infer<typeof generatedReportSchema>;

function parsePriorityOrder(answer: string, count: number) {
  const json = answer
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }

  const parsed = priorityResponseSchema.safeParse(value);
  if (!parsed.success || parsed.data.priorityOrder.length !== count) {
    return null;
  }

  const indexes = new Set(parsed.data.priorityOrder);
  if (
    indexes.size !== count ||
    parsed.data.priorityOrder.some((index) => index >= count)
  ) {
    return null;
  }

  return parsed.data.priorityOrder;
}

export async function prioritizeInsightReport(
  supabase: SupabaseClient<Database>,
  businessId: string,
  report: GeneratedReport,
) {
  if (report.insights.length === 0) {
    return {
      provider: "rules" as const,
      message: "Insights were prioritized using evidence-based business rules.",
    };
  }

  const aiResult = await getAssistantAnswer({
    context: {
      insights: report.insights.map((insight, index) => ({
        key: index,
        kind: insight.kind,
        priority: insight.priority,
        title: insight.title,
        observedFinding: insight.finding,
        recommendation: insight.recommendation,
      })),
    },
    history: [],
    question:
      "Prioritize these already-computed business insights by practical urgency and opportunity. Do not invent, alter, or summarize facts. Return only valid JSON in this exact shape: {\"priorityOrder\":[0,1]}. Include every supplied numeric key exactly once, with the most urgent first. If there are no keys, return {\"priorityOrder\":[]}.",
  });

  if (!aiResult.success) {
    return {
      provider: "rules" as const,
      message:
        "Insights were generated using evidence-based priorities; AI prioritization is temporarily unavailable.",
    };
  }

  const priorityOrder = parsePriorityOrder(
    aiResult.answer,
    report.insights.length,
  );
  if (!priorityOrder) {
    return {
      provider: "rules" as const,
      message:
        "Insights were generated, but the AI priority response was invalid. The evidence-based order is shown.",
    };
  }

  const { error } = await supabase.rpc("prioritize_business_insights", {
    p_business_id: businessId,
    p_report_id: report.id,
    p_ordered_insight_ids: priorityOrder.map(
      (index) => report.insights[index].id,
    ),
    p_provider: aiResult.provider,
  });

  if (error) {
    console.error("[Orbis Insights] AI priority could not be saved.", {
      code: error.code,
    });
    return {
      provider: "rules" as const,
      message:
        "Insights were generated, but AI prioritization could not be saved. The evidence-based order is shown.",
    };
  }

  return {
    provider: aiResult.provider,
    message: `Insights prioritized by ${aiResult.provider === "gemini" ? "Gemini" : "Groq"} using their recorded evidence.`,
  };
}
