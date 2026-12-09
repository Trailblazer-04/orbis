"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  campaignIdSchema,
  campaignSchema,
  type Campaign,
} from "@/lib/validations/agency";

export type CampaignActionResult =
  | { success: true; campaign?: Campaign }
  | { success: false; message: string };

async function getCampaignManager() {
  const context = await getActiveBusinessContext("campaigns");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage campaigns.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage campaigns.",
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
      error: "Campaigns is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage campaigns.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

export async function saveCampaignAction(
  campaignId: string | null,
  formData: FormData,
): Promise<CampaignActionResult> {
  let validatedId: string | null = null;
  if (campaignId !== null) {
    const idResult = campaignIdSchema.safeParse(campaignId);
    if (!idResult.success) {
      return { success: false, message: "Invalid campaign." };
    }
    validatedId = idResult.data;
  }

  const channels = formData
    .getAll("channels")
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0);

  const parsed = campaignSchema.safeParse({
    customerId: formData.get("customerId"),
    name: formData.get("name"),
    objective: formData.get("objective") ?? "",
    channels,
    budget: formData.get("budget") ?? "0",
    spent: formData.get("spent") ?? "0",
    leadId: formData.get("leadId") ?? "",
    startDate: formData.get("startDate"),
    deadline: formData.get("deadline"),
    status: formData.get("status") ?? "planning",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid campaign details.",
    };
  }

  const manager = await getCampaignManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_campaign", {
    p_business_id: manager.businessId,
    p_campaign_id: validatedId,
    p_customer_id: parsed.data.customerId,
    p_name: parsed.data.name,
    p_objective: parsed.data.objective,
    p_channels: parsed.data.channels,
    p_budget: parsed.data.budget,
    p_spent: parsed.data.spent,
    p_lead_id: parsed.data.leadId,
    p_start_date: parsed.data.startDate,
    p_deadline: parsed.data.deadline,
    p_status: parsed.data.status,
    p_notes: parsed.data.notes,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not save campaign. Please try again.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/campaigns");
  revalidatePath("/dashboard/campaign-tasks");
  revalidatePath("/dashboard/customers");
  return { success: true, campaign: data };
}
