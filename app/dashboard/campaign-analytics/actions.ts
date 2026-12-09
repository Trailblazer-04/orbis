"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  campaignMetricIdSchema,
  campaignMetricSchema,
  type CampaignChannelMetric,
} from "@/lib/validations/agency";

export type MetricActionResult =
  | { success: true; metric?: CampaignChannelMetric }
  | { success: false; message: string };

async function getAnalyticsManager() {
  const context = await getActiveBusinessContext("campaign-analytics");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage analytics.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage analytics.",
    };
  }
  if (context.status === "error") {
    return {
      ok: false as const,
      error: context.error.message ?? "The active workspace could not be loaded.",
    };
  }
  if (context.status === "module-disabled") {
    return {
      ok: false as const,
      error: "Campaign Analytics is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can record campaign metrics.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

export async function saveCampaignMetricAction(
  metricId: string | null,
  formData: FormData,
): Promise<MetricActionResult> {
  let validatedId: string | null = null;
  if (metricId !== null) {
    const idResult = campaignMetricIdSchema.safeParse(metricId);
    if (!idResult.success) {
      return { success: false, message: "Invalid metric entry." };
    }
    validatedId = idResult.data;
  }

  const parsed = campaignMetricSchema.safeParse({
    campaignId: formData.get("campaignId"),
    channel: formData.get("channel"),
    metricDate: formData.get("metricDate"),
    impressions: formData.get("impressions") ?? "0",
    reach: formData.get("reach") ?? "0",
    engagement: formData.get("engagement") ?? "0",
    clicks: formData.get("clicks") ?? "0",
    conversions: formData.get("conversions") ?? "0",
    spend: formData.get("spend") ?? "0",
    attributedRevenue: formData.get("attributedRevenue") ?? "0",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid performance metrics.",
    };
  }

  const manager = await getAnalyticsManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_campaign_metric", {
    p_business_id: manager.businessId,
    p_metric_id: validatedId,
    p_campaign_id: parsed.data.campaignId,
    p_channel: parsed.data.channel,
    p_metric_date: parsed.data.metricDate,
    p_impressions: parsed.data.impressions,
    p_reach: parsed.data.reach,
    p_engagement: parsed.data.engagement,
    p_clicks: parsed.data.clicks,
    p_conversions: parsed.data.conversions,
    p_spend: parsed.data.spend,
    p_attributed_revenue: parsed.data.attributedRevenue,
    p_notes: parsed.data.notes,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not save performance metrics.",
    };
  }

  revalidatePath("/dashboard/campaign-analytics");
  return { success: true, metric: data };
}

export async function deleteCampaignMetricAction(
  metricId: string,
): Promise<MetricActionResult> {
  const idResult = campaignMetricIdSchema.safeParse(metricId);
  if (!idResult.success) {
    return { success: false, message: "Invalid metric entry." };
  }

  const manager = await getAnalyticsManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("campaign_channel_metrics")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return { success: false, message: "Metric entry not found." };
  }

  revalidatePath("/dashboard/campaign-analytics");
  return { success: true };
}
