"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  manualTimeSchema,
  startTimerSchema,
  timeEntryIdSchema,
  type TimeEntry,
} from "@/lib/validations/consulting";

export type TimeActionResult =
  | { success: true; entry?: TimeEntry; message?: string }
  | { success: false; message: string };

async function getTimeMember() {
  const context = await getActiveBusinessContext("time-tracking");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to track time.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to track time.",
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
      error: "Time Tracking is not enabled for this workspace.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
    userId: context.user.id,
    isAdmin:
      context.membership.role === "owner" ||
      context.membership.role === "admin",
  };
}

export async function startTimeTimerAction(
  formData: FormData,
): Promise<TimeActionResult> {
  const parsed = startTimerSchema.safeParse({
    engagementId: formData.get("engagementId"),
    taskId: formData.get("taskId") ?? "",
    description: formData.get("description"),
    isBillable: formData.get("isBillable") === "on",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid timer details.",
    };
  }

  const member = await getTimeMember();
  if (!member.ok) {
    return { success: false, message: member.error };
  }

  const { data, error } = await member.supabase.rpc("start_time_timer", {
    p_business_id: member.businessId,
    p_engagement_id: parsed.data.engagementId,
    p_task_id: parsed.data.taskId,
    p_description: parsed.data.description,
    p_is_billable: parsed.data.isBillable,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not start timer. Please try again.",
    };
  }

  revalidatePath("/dashboard/time-tracking");
  return { success: true, entry: data, message: "Timer started." };
}

export async function stopTimeTimerAction(
  entryId: string,
): Promise<TimeActionResult> {
  const idResult = timeEntryIdSchema.safeParse(entryId);
  if (!idResult.success) {
    return { success: false, message: "Invalid timer entry." };
  }

  const member = await getTimeMember();
  if (!member.ok) {
    return { success: false, message: member.error };
  }

  const { data, error } = await member.supabase.rpc("stop_time_timer", {
    p_business_id: member.businessId,
    p_entry_id: idResult.data,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not stop timer. Please try again.",
    };
  }

  revalidatePath("/dashboard/time-tracking");
  return { success: true, entry: data, message: "Time entry saved." };
}

export async function logManualTimeAction(
  formData: FormData,
): Promise<TimeActionResult> {
  const parsed = manualTimeSchema.safeParse({
    engagementId: formData.get("engagementId"),
    taskId: formData.get("taskId") ?? "",
    entryDate: formData.get("entryDate"),
    hours: formData.get("hours"),
    description: formData.get("description"),
    isBillable: formData.get("isBillable") === "on",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid time entry details.",
    };
  }

  const member = await getTimeMember();
  if (!member.ok) {
    return { success: false, message: member.error };
  }

  const durationMinutes = Math.max(1, Math.round(parsed.data.hours * 60));

  const { data, error } = await member.supabase.rpc("log_manual_time_entry", {
    p_business_id: member.businessId,
    p_engagement_id: parsed.data.engagementId,
    p_task_id: parsed.data.taskId,
    p_entry_date: parsed.data.entryDate,
    p_duration_minutes: durationMinutes,
    p_description: parsed.data.description,
    p_is_billable: parsed.data.isBillable,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not log time. Please try again.",
    };
  }

  revalidatePath("/dashboard/time-tracking");
  return { success: true, entry: data, message: "Time entry logged." };
}

export async function deleteTimeEntryAction(
  entryId: string,
): Promise<TimeActionResult> {
  const idResult = timeEntryIdSchema.safeParse(entryId);
  if (!idResult.success) {
    return { success: false, message: "Invalid time entry." };
  }

  const member = await getTimeMember();
  if (!member.ok) {
    return { success: false, message: member.error };
  }

  let query = member.supabase
    .from("time_entries")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", member.businessId);

  if (!member.isAdmin) {
    query = query.eq("user_id", member.userId);
  }

  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return {
      success: false,
      message: "This time entry could not be deleted.",
    };
  }

  revalidatePath("/dashboard/time-tracking");
  return { success: true, message: "Time entry deleted." };
}
