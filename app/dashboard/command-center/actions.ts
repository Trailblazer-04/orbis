"use server";

import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { getAssistantAnswer } from "@/lib/assistant/provider";

const assistantRequestSchema = z.object({
  question: z.string().trim().min(2).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1200),
      }),
    )
    .max(10),
});

export type AssistantActionResult =
  | { success: true; answer: string; provider: "gemini" | "groq" }
  | { success: false; message: string };

function filterAssistantContext(
  context: unknown,
  enabledModuleKeys: ReadonlySet<string>,
) {
  const parsed = z.record(z.string(), z.unknown()).safeParse(context);
  if (!parsed.success) {
    return null;
  }

  const filtered = { ...parsed.data };
  if (!enabledModuleKeys.has("orders")) {
    delete filtered.currentMonth;
    delete filtered.sixMonthSalesTrend;
    delete filtered.orderStatuses;
    delete filtered.recentOrders;
  }
  if (
    !enabledModuleKeys.has("customers") ||
    !enabledModuleKeys.has("orders")
  ) {
    delete filtered.topCustomersByCollectedRevenue;
  }
  if (!enabledModuleKeys.has("products") || !enabledModuleKeys.has("orders")) {
    delete filtered.topProductsByUnitsSold;
  }
  if (!enabledModuleKeys.has("inventory")) {
    delete filtered.inventorySummary;
    delete filtered.lowStockProducts;
  }

  filtered.enabledModules = [...enabledModuleKeys];
  return filtered;
}

export async function askBusinessAssistant(
  input: unknown,
): Promise<AssistantActionResult> {
  const parsed = assistantRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Your message could not be read. Please shorten it and try again.",
    };
  }

  const context = await getActiveBusinessContext("command-center");
  if (context.status === "unauthenticated") {
    return {
      success: false,
      message: "Your session has expired. Sign in again to continue.",
    };
  }
  if (context.status === "module-disabled") {
    return {
      success: false,
      message: "The AI Command Center is not enabled for this workspace.",
    };
  }
  if (context.status !== "ready") {
    return {
      success: false,
      message: "We couldn't find your business workspace. Refresh and try again.",
    };
  }

  const enabledModuleSet = new Set(context.enabledModuleKeys);
  const hasServiceModules =
    enabledModuleSet.has("services") || enabledModuleSet.has("appointments");
  const hasConsultingModules =
    enabledModuleSet.has("engagements") || enabledModuleSet.has("tasks");
  const hasAgencyModules =
    enabledModuleSet.has("campaigns") || enabledModuleSet.has("campaign-tasks");
  const hasManufacturingModules =
    enabledModuleSet.has("bom") || enabledModuleSet.has("production");

  const [
    assistantResult,
    serviceResult,
    consultingResult,
    agencyResult,
    mfgResult,
  ] = await Promise.all([
    context.supabase.rpc("get_business_assistant_context", {
      p_business_id: context.businessId,
    }),
    hasServiceModules
      ? context.supabase.rpc("get_service_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasConsultingModules
      ? context.supabase.rpc("get_consulting_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasAgencyModules
      ? context.supabase.rpc("get_agency_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasManufacturingModules
      ? context.supabase.rpc("get_manufacturing_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (assistantResult.error || !assistantResult.data) {
    return {
      success: false,
      message: "We couldn't retrieve your business data. Please try again.",
    };
  }

  const businessContext = filterAssistantContext(
    assistantResult.data,
    enabledModuleSet,
  );
  if (!businessContext) {
    return {
      success: false,
      message: "We couldn't validate your business data. Please try again.",
    };
  }

  if (hasServiceModules && serviceResult.data && !serviceResult.error) {
    businessContext.serviceOperations = serviceResult.data;
  }
  if (hasConsultingModules && consultingResult.data && !consultingResult.error) {
    businessContext.consultingOperations = consultingResult.data;
  }
  if (hasAgencyModules && agencyResult.data && !agencyResult.error) {
    businessContext.agencyOperations = agencyResult.data;
  }
  if (hasManufacturingModules && mfgResult.data && !mfgResult.error) {
    businessContext.manufacturingOperations = mfgResult.data;
  }

  return getAssistantAnswer({
    context: businessContext,
    history: parsed.data.history,
    question: parsed.data.question,
  });
}
