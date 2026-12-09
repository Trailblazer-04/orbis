"use server";

import { revalidatePath } from "next/cache";
import {
  generatedReportSchema,
  prioritizeInsightReport,
} from "@/lib/insights/report";
import {
  insightActionIdSchema,
  insightDecisionSchema,
  type InsightActionResult,
} from "@/lib/validations/insight";
import { getActiveBusinessContext } from "@/lib/business-workspace";

async function getInsightManager(ownerOnly = false) {
  const context = await getActiveBusinessContext("insights");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage business insights.",
    } as const;
  }
  if (context.status === "error") {
    return { error: "Your business membership could not be verified." } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Insights is not enabled for this workspace." } as const;
  }
  if (context.status === "no-business") {
    return { error: "You need a business workspace to view insights." } as const;
  }
  if (ownerOnly && context.membership.role !== "owner") {
    return {
      error: "Only the business owner can approve or reject suggested actions.",
    } as const;
  }
  if (
    !ownerOnly &&
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can generate insights.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
  } as const;
}

export async function generateBusinessInsights(): Promise<InsightActionResult> {
  const manager = await getInsightManager();
  if ("error" in manager && typeof manager.error === "string") {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "generate_business_insight_report",
    { p_business_id: manager.businessId },
  );
  if (error) {
    if (error.code === "42501") {
      return {
        success: false,
        message: "Only business owners and admins can generate insights.",
      };
    }
    if (error.code === "PGRST202") {
      return {
        success: false,
        message:
          "The insights database migration is not installed yet. Apply the latest Supabase migration and try again.",
      };
    }
    console.error("[Orbis Insights] Report generation failed.", {
      code: error.code,
    });
    return {
      success: false,
      message: "The business analysis could not be saved. Please try again.",
    };
  }

  const parsedReport = generatedReportSchema.safeParse(data);
  if (!parsedReport.success) {
    return {
      success: false,
      message: "The insight report could not be validated. Please try again.",
    };
  }

  const report = parsedReport.data;
  const { provider, message } = await prioritizeInsightReport(
    manager.supabase,
    manager.businessId,
    report,
  );

  revalidatePath("/dashboard/insights");
  revalidatePath("/dashboard/inventory");
  return {
    success: true,
    reportId: report.id,
    provider,
    message,
  };
}

export async function decideBusinessInsightAction(
  actionId: string,
  decision: string,
): Promise<InsightActionResult> {
  const idResult = insightActionIdSchema.safeParse(actionId);
  const decisionResult = insightDecisionSchema.safeParse(decision);
  if (!idResult.success || !decisionResult.success) {
    return { success: false, message: "Choose a valid insight action and decision." };
  }

  const manager = await getInsightManager(true);
  if ("error" in manager && typeof manager.error === "string") {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.rpc(
    "decide_business_insight_action",
    {
      p_business_id: manager.businessId,
      p_action_id: idResult.data,
      p_decision: decisionResult.data,
    },
  );

  if (error) {
    if (error.code === "42501") {
      return {
        success: false,
        message: "Only the business owner can approve or reject actions.",
      };
    }
    if (error.message.includes("Business data changed")) {
      return {
        success: false,
        message:
          "This stock recommendation is out of date. Generate fresh insights before approving it.",
      };
    }
    if (error.message.includes("already been reviewed")) {
      return {
        success: false,
        message: "This action has already been reviewed. Refresh the page.",
      };
    }
    if (error.message.includes("Insight action not found")) {
      return {
        success: false,
        message: "This action could not be found. Refresh the page.",
      };
    }
    console.error("[Orbis Insights] Action review failed.", {
      code: error.code,
    });
    return {
      success: false,
      message: "The action could not be completed. Please refresh and try again.",
    };
  }

  revalidatePath("/dashboard/insights");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/orders");

  return {
    success: true,
    message:
      decisionResult.data === "approved"
        ? "Recommendation approved and recorded."
        : "Recommendation rejected and recorded.",
  };
}
