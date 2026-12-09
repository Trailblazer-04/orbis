"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  contentPostIdSchema,
  contentPostSchema,
  contentStatusSchema,
  type ContentPost,
} from "@/lib/validations/agency";

export type ContentPostActionResult =
  | { success: true; post?: ContentPost }
  | { success: false; message: string };

async function getCalendarManager() {
  const context = await getActiveBusinessContext("content-calendar");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage the calendar.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage the content calendar.",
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
      error: "Content Calendar is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage content posts.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

export async function saveContentPostAction(
  postId: string | null,
  formData: FormData,
): Promise<ContentPostActionResult> {
  let validatedId: string | null = null;
  if (postId !== null) {
    const idResult = contentPostIdSchema.safeParse(postId);
    if (!idResult.success) {
      return { success: false, message: "Invalid content post." };
    }
    validatedId = idResult.data;
  }

  const parsed = contentPostSchema.safeParse({
    customerId: formData.get("customerId"),
    campaignId: formData.get("campaignId") ?? "",
    deliverableId: formData.get("deliverableId") ?? "",
    taskId: formData.get("taskId") ?? "",
    title: formData.get("title"),
    caption: formData.get("caption") ?? "",
    channel: formData.get("channel"),
    publishDate: formData.get("publishDate"),
    publishTime: formData.get("publishTime") ?? "",
    assignedTo: formData.get("assignedTo") ?? "",
    status: formData.get("status") ?? "planned",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid content post details.",
    };
  }

  const manager = await getCalendarManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_content_post", {
    p_business_id: manager.businessId,
    p_post_id: validatedId,
    p_customer_id: parsed.data.customerId,
    p_campaign_id: parsed.data.campaignId,
    p_deliverable_id: parsed.data.deliverableId,
    p_task_id: parsed.data.taskId,
    p_title: parsed.data.title,
    p_caption: parsed.data.caption,
    p_channel: parsed.data.channel,
    p_publish_date: parsed.data.publishDate,
    p_publish_time: parsed.data.publishTime,
    p_assigned_to: parsed.data.assignedTo,
    p_status: parsed.data.status,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not save content post.",
    };
  }

  revalidatePath("/dashboard/content-calendar");
  return { success: true, post: data };
}

export async function updateContentPostStatusAction(
  postId: string,
  status: string,
): Promise<ContentPostActionResult> {
  const idResult = contentPostIdSchema.safeParse(postId);
  const statusResult = contentStatusSchema.safeParse(status);
  if (!idResult.success || !statusResult.success) {
    return { success: false, message: "Choose a valid post and status." };
  }

  const context = await getActiveBusinessContext("content-calendar");
  if (context.status !== "ready") {
    return {
      success: false,
      message: "Your workspace session could not be verified.",
    };
  }

  const { data, error } = await context.supabase.rpc(
    "update_content_post_status",
    {
      p_business_id: context.businessId,
      p_post_id: idResult.data,
      p_status: statusResult.data,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not update post status.",
    };
  }

  revalidatePath("/dashboard/content-calendar");
  return { success: true, post: data };
}

export async function deleteContentPostAction(
  postId: string,
): Promise<ContentPostActionResult> {
  const idResult = contentPostIdSchema.safeParse(postId);
  if (!idResult.success) {
    return { success: false, message: "Invalid content post." };
  }

  const manager = await getCalendarManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("content_posts")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return { success: false, message: "Content post not found." };
  }

  revalidatePath("/dashboard/content-calendar");
  return { success: true };
}
