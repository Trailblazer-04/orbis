"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  deliverableIdSchema,
  deliverableSchema,
  deliverableVersionSchema,
  type Deliverable,
  type DeliverableReview,
} from "@/lib/validations/agency";

export type DeliverableActionResult =
  | { success: true; deliverable?: Deliverable; message?: string }
  | { success: false; message: string };

const MAX_ASSET_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "application/pdf",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

async function getDeliverableContext(adminOnly = false) {
  const context = await getActiveBusinessContext("deliverables");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage deliverables.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage deliverables.",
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
      error: "Deliverables is not enabled for this workspace.",
    };
  }

  const isAdmin =
    context.membership.role === "owner" ||
    context.membership.role === "admin";
  if (adminOnly && !isAdmin) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage deliverables.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
    isAdmin,
  };
}

function revalidateDeliverablePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/deliverables");
  revalidatePath("/dashboard/campaigns");
  revalidatePath("/dashboard/campaign-tasks");
}

export async function saveDeliverableAction(
  deliverableId: string | null,
  formData: FormData,
): Promise<DeliverableActionResult> {
  let validatedId: string | null = null;
  if (deliverableId !== null) {
    const idResult = deliverableIdSchema.safeParse(deliverableId);
    if (!idResult.success) {
      return { success: false, message: "Invalid deliverable." };
    }
    validatedId = idResult.data;
  }

  const parsed = deliverableSchema.safeParse({
    customerId: formData.get("customerId"),
    campaignId: formData.get("campaignId") ?? "",
    taskId: formData.get("taskId") ?? "",
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    deliverableType: formData.get("deliverableType") ?? "design",
    assignedTo: formData.get("assignedTo") ?? "",
    dueDate: formData.get("dueDate") ?? "",
    status: formData.get("status") ?? "draft",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid deliverable details.",
    };
  }

  const manager = await getDeliverableContext(true);
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_deliverable", {
    p_business_id: manager.businessId,
    p_deliverable_id: validatedId,
    p_customer_id: parsed.data.customerId,
    p_campaign_id: parsed.data.campaignId,
    p_task_id: parsed.data.taskId,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_deliverable_type: parsed.data.deliverableType,
    p_assigned_to: parsed.data.assignedTo,
    p_due_date: parsed.data.dueDate,
    p_status: parsed.data.status,
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not save deliverable.",
    };
  }

  revalidateDeliverablePaths();
  return { success: true, deliverable: data };
}

export async function submitDeliverableVersionAction(
  formData: FormData,
): Promise<DeliverableActionResult> {
  const parsed = deliverableVersionSchema.safeParse({
    deliverableId: formData.get("deliverableId"),
    notes: formData.get("notes") ?? "",
    externalUrl: formData.get("externalUrl") ?? "",
    submitForReview: formData.get("submitForReview") === "on",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid version details.",
    };
  }

  const ctx = await getDeliverableContext(false);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const rawFile = formData.get("assetFile");
  let filePath: string | null = null;
  let fileName: string | null = null;
  let fileMimeType: string | null = null;
  let fileSizeBytes: number | null = null;

  if (rawFile instanceof File && rawFile.size > 0) {
    if (rawFile.size > MAX_ASSET_BYTES) {
      return {
        success: false,
        message: "File size must be 50 MB or smaller.",
      };
    }
    if (rawFile.type && !ALLOWED_MIME_TYPES.has(rawFile.type)) {
      return {
        success: false,
        message:
          "Supported file formats: PNG, JPG, WebP, GIF, SVG, PDF, MP4, WebM, and MOV.",
      };
    }

    const cleanName = rawFile.name
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .slice(-80);
    const objectPath = `${ctx.businessId}/${parsed.data.deliverableId}/${Date.now()}-${cleanName}`;

    const { error: uploadError } = await ctx.supabase.storage
      .from("deliverable-assets")
      .upload(objectPath, rawFile, {
        contentType: rawFile.type || "application/octet-stream",
        upsert: false,
      });

    if (uploadError) {
      console.error("[Deliverables] Storage upload failed.", {
        message: uploadError.message,
      });
      return {
        success: false,
        message:
          "Could not upload file to storage. Ensure the deliverable-assets bucket migration is applied.",
      };
    }

    filePath = objectPath;
    fileName = rawFile.name.slice(0, 160);
    fileMimeType = rawFile.type || null;
    fileSizeBytes = rawFile.size;
  }

  if (!filePath && !parsed.data.externalUrl) {
    return {
      success: false,
      message: "Attach a creative file or provide an external asset link.",
    };
  }

  const { data, error } = await ctx.supabase.rpc(
    "submit_deliverable_version",
    {
      p_business_id: ctx.businessId,
      p_deliverable_id: parsed.data.deliverableId,
      p_notes: parsed.data.notes,
      p_file_path: filePath,
      p_file_name: fileName,
      p_file_mime_type: fileMimeType,
      p_file_size_bytes: fileSizeBytes,
      p_external_url: parsed.data.externalUrl,
      p_submit_for_review: parsed.data.submitForReview,
    },
  );

  if (error || !data) {
    if (filePath) {
      await ctx.supabase.storage.from("deliverable-assets").remove([filePath]);
    }
    return {
      success: false,
      message: error?.message ?? "Could not submit deliverable version.",
    };
  }

  revalidateDeliverablePaths();
  revalidatePath(`/review/${data.review_token}`);
  return {
    success: true,
    deliverable: data,
    message: parsed.data.submitForReview
      ? `Version v${data.current_version} submitted for client review.`
      : `Version v${data.current_version} saved.`,
  };
}

export async function addAgencyDeliverableCommentAction(
  deliverableId: string,
  comment: string,
): Promise<{ success: true; review: DeliverableReview } | { success: false; message: string }> {
  const idResult = deliverableIdSchema.safeParse(deliverableId);
  const trimmed = comment.trim();
  if (!idResult.success || trimmed.length < 1 || trimmed.length > 2000) {
    return {
      success: false,
      message: "Enter a comment between 1 and 2000 characters.",
    };
  }

  const ctx = await getDeliverableContext(false);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { data, error } = await ctx.supabase.rpc(
    "add_agency_deliverable_comment",
    {
      p_business_id: ctx.businessId,
      p_deliverable_id: idResult.data,
      p_comment: trimmed,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not post comment.",
    };
  }

  revalidateDeliverablePaths();
  return { success: true, review: data };
}
