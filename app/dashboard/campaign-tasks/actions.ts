"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  campaignTaskIdSchema,
  campaignTaskSchema,
  type CampaignTask,
} from "@/lib/validations/agency";
import { taskStatusSchema } from "@/lib/validations/consulting";

export type CampaignTaskActionResult =
  | { success: true; task?: CampaignTask }
  | { success: false; message: string };

async function getCampaignTaskManager() {
  const context = await getActiveBusinessContext("campaign-tasks");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage tasks.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage tasks.",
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
      error: "Campaign Tasks is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage campaign tasks.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateAgencyPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/campaign-tasks");
  revalidatePath("/dashboard/campaigns");
}

export async function saveCampaignTaskAction(
  taskId: string | null,
  formData: FormData,
): Promise<CampaignTaskActionResult> {
  let validatedId: string | null = null;
  if (taskId !== null) {
    const idResult = campaignTaskIdSchema.safeParse(taskId);
    if (!idResult.success) {
      return { success: false, message: "Invalid campaign task." };
    }
    validatedId = idResult.data;
  }

  const parsed = campaignTaskSchema.safeParse({
    campaignId: formData.get("campaignId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    channel: formData.get("channel") ?? "",
    assignedTo: formData.get("assignedTo") ?? "",
    priority: formData.get("priority") ?? "medium",
    status: formData.get("status") ?? "todo",
    dueDate: formData.get("dueDate") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid task details.",
    };
  }

  const manager = await getCampaignTaskManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_campaign_task", {
    p_business_id: manager.businessId,
    p_task_id: validatedId,
    p_campaign_id: parsed.data.campaignId,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_channel: parsed.data.channel,
    p_assigned_to: parsed.data.assignedTo,
    p_priority: parsed.data.priority,
    p_status: parsed.data.status,
    p_due_date: parsed.data.dueDate,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not save task. Please try again.",
    };
  }

  revalidateAgencyPaths();
  return { success: true, task: data };
}

export async function updateCampaignTaskStatusAction(
  taskId: string,
  status: string,
): Promise<CampaignTaskActionResult> {
  const idResult = campaignTaskIdSchema.safeParse(taskId);
  const statusResult = taskStatusSchema.safeParse(status);
  if (!idResult.success || !statusResult.success) {
    return { success: false, message: "Choose a valid task and status." };
  }

  const context = await getActiveBusinessContext("campaign-tasks");
  if (context.status !== "ready") {
    return {
      success: false,
      message: "Your workspace session could not be verified.",
    };
  }

  const { data, error } = await context.supabase.rpc(
    "update_campaign_task_status",
    {
      p_business_id: context.businessId,
      p_task_id: idResult.data,
      p_status: statusResult.data,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not update task status.",
    };
  }

  revalidateAgencyPaths();
  return { success: true, task: data };
}

export async function deleteCampaignTaskAction(
  taskId: string,
): Promise<CampaignTaskActionResult> {
  const idResult = campaignTaskIdSchema.safeParse(taskId);
  if (!idResult.success) {
    return { success: false, message: "Invalid task." };
  }

  const manager = await getCampaignTaskManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("campaign_tasks")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return { success: false, message: "This task could not be found." };
  }

  revalidateAgencyPaths();
  return { success: true };
}
