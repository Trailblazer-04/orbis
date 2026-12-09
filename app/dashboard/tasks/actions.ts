"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  engagementTaskSchema,
  taskCommentSchema,
  taskIdSchema,
  taskStatusSchema,
  type TaskActionResult,
  type TaskComment,
} from "@/lib/validations/consulting";

async function getTaskManager() {
  const context = await getActiveBusinessContext("tasks");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage tasks.",
    } as const;
  }
  if (context.status === "no-business") {
    return {
      error: "You need a business workspace to manage tasks.",
    } as const;
  }
  if (context.status === "error") {
    return { error: context.error.message } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Deliverables & Tasks is not enabled for this workspace." } as const;
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can manage tasks.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
  } as const;
}

function getFieldErrors(error: z.ZodError) {
  const fieldErrors: NonNullable<
    Extract<TaskActionResult, { success: false }>["fieldErrors"]
  > = {};

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      typeof field === "string" &&
      field in
        {
          engagementId: true,
          title: true,
          description: true,
          assignedTo: true,
          priority: true,
          status: true,
          dueDate: true,
        }
    ) {
      const key = field as keyof typeof fieldErrors;
      fieldErrors[key] ??= issue.message;
    }
  }

  return fieldErrors;
}

function revalidateTaskPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/engagements");
}

export async function saveEngagementTaskAction(
  taskId: string | null,
  formData: FormData,
): Promise<TaskActionResult> {
  let validatedId: string | null = null;
  if (taskId !== null) {
    const idResult = taskIdSchema.safeParse(taskId);
    if (!idResult.success) {
      return { success: false, message: "Invalid task." };
    }
    validatedId = idResult.data;
  }

  const parsed = engagementTaskSchema.safeParse({
    engagementId: formData.get("engagementId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    assignedTo: formData.get("assignedTo") ?? "",
    priority: formData.get("priority") ?? "medium",
    status: formData.get("status") ?? "todo",
    dueDate: formData.get("dueDate") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: "Please correct the highlighted task details.",
      fieldErrors: getFieldErrors(parsed.error),
    };
  }

  const manager = await getTaskManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_engagement_task", {
    p_business_id: manager.businessId,
    p_task_id: validatedId,
    p_engagement_id: parsed.data.engagementId,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_assigned_to: parsed.data.assignedTo,
    p_priority: parsed.data.priority,
    p_status: parsed.data.status,
    p_due_date: parsed.data.dueDate,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "The task could not be saved. Please try again.",
    };
  }

  revalidateTaskPaths();
  return { success: true, task: data };
}

export async function deleteEngagementTaskAction(
  taskId: string,
): Promise<TaskActionResult> {
  const idResult = taskIdSchema.safeParse(taskId);
  if (!idResult.success) {
    return { success: false, message: "Invalid task." };
  }

  const manager = await getTaskManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("engagement_tasks")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return {
      success: false,
      message: "This task could not be found in your business.",
    };
  }

  revalidateTaskPaths();
  return { success: true };
}

export async function updateAssignedTaskStatusAction(
  taskId: string,
  status: string,
): Promise<TaskActionResult> {
  const idResult = taskIdSchema.safeParse(taskId);
  const statusResult = taskStatusSchema.safeParse(status);
  if (!idResult.success || !statusResult.success) {
    return { success: false, message: "Choose a valid task and status." };
  }

  const context = await getActiveBusinessContext("tasks");
  if (context.status !== "ready") {
    return {
      success: false,
      message: "Your workspace session could not be verified.",
    };
  }

  const { data, error } = await context.supabase.rpc(
    "update_assigned_task_status",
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

  revalidateTaskPaths();
  return { success: true, task: data };
}

export async function addTaskCommentAction(
  taskId: string,
  body: string,
): Promise<{ success: true; comment: TaskComment } | { success: false; message: string }> {
  const parsed = taskCommentSchema.safeParse({ taskId, body });
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter a valid progress note.",
    };
  }

  const context = await getActiveBusinessContext("tasks");
  if (context.status !== "ready") {
    return {
      success: false,
      message: "Your workspace session could not be verified.",
    };
  }

  const { data, error } = await context.supabase.rpc("add_task_comment", {
    p_business_id: context.businessId,
    p_task_id: parsed.data.taskId,
    p_body: parsed.data.body,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not add progress note.",
    };
  }

  revalidatePath("/dashboard/tasks");
  return { success: true, comment: data };
}
