"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  engagementIdSchema,
  engagementSchema,
  engagementStatusSchema,
  type EngagementActionResult,
} from "@/lib/validations/consulting";

const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

async function getEngagementManager() {
  const context = await getActiveBusinessContext("engagements");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage engagements.",
    } as const;
  }
  if (context.status === "no-business") {
    return {
      error: "You need a business workspace to manage engagements.",
    } as const;
  }
  if (context.status === "error") {
    return { error: context.error.message } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Engagements is not enabled for this workspace." } as const;
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can manage engagements.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
  } as const;
}

function getFieldErrors(error: z.ZodError) {
  const fieldErrors: NonNullable<
    Extract<EngagementActionResult, { success: false }>["fieldErrors"]
  > = {};

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      typeof field === "string" &&
      field in
        {
          customerId: true,
          title: true,
          objective: true,
          description: true,
          leadId: true,
          startDate: true,
          deadline: true,
          status: true,
          feeAmount: true,
          amountPaid: true,
          invoiceNumber: true,
        }
    ) {
      const key = field as keyof typeof fieldErrors;
      fieldErrors[key] ??= issue.message;
    }
  }

  return fieldErrors;
}

function revalidateConsultingPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/engagements");
  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/customers");
}

export async function saveEngagementAction(
  engagementId: string | null,
  formData: FormData,
): Promise<EngagementActionResult> {
  let validatedId: string | null = null;
  if (engagementId !== null) {
    const idResult = engagementIdSchema.safeParse(engagementId);
    if (!idResult.success) {
      return { success: false, message: "Invalid engagement." };
    }
    validatedId = idResult.data;
  }

  const parsed = engagementSchema.safeParse({
    customerId: formData.get("customerId"),
    title: formData.get("title"),
    objective: formData.get("objective") ?? "",
    description: formData.get("description") ?? "",
    leadId: formData.get("leadId") ?? "",
    startDate: formData.get("startDate"),
    deadline: formData.get("deadline"),
    status: formData.get("status") ?? "upcoming",
    feeAmount: formData.get("feeAmount") ?? "0",
    amountPaid: formData.get("amountPaid") ?? "0",
    invoiceNumber: formData.get("invoiceNumber") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: "Please correct the highlighted engagement details.",
      fieldErrors: getFieldErrors(parsed.error),
    };
  }

  const manager = await getEngagementManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_engagement", {
    p_business_id: manager.businessId,
    p_engagement_id: validatedId,
    p_customer_id: parsed.data.customerId,
    p_title: parsed.data.title,
    p_objective: parsed.data.objective,
    p_description: parsed.data.description,
    p_lead_id: parsed.data.leadId,
    p_start_date: parsed.data.startDate,
    p_deadline: parsed.data.deadline,
    p_status: parsed.data.status,
    p_fee_amount: parsed.data.feeAmount,
    p_amount_paid: parsed.data.amountPaid,
    p_invoice_number: parsed.data.invoiceNumber,
  });

  if (error || !data) {
    return {
      success: false,
      message:
        error?.message ?? "The engagement could not be saved. Please try again.",
    };
  }

  revalidateConsultingPaths();
  return { success: true, engagement: data };
}

export async function updateEngagementBillingAction(
  engagementId: string,
  formData: FormData,
): Promise<EngagementActionResult> {
  const idResult = engagementIdSchema.safeParse(engagementId);
  if (!idResult.success) {
    return { success: false, message: "Invalid engagement." };
  }

  const statusResult = engagementStatusSchema.safeParse(formData.get("status"));
  const amountResult = moneySchema.safeParse(formData.get("amountPaid"));
  const invoiceNumber = String(formData.get("invoiceNumber") ?? "").trim();

  if (!statusResult.success) {
    return { success: false, message: "Choose a valid engagement status." };
  }
  if (!amountResult.success) {
    return {
      success: false,
      message:
        amountResult.error.issues[0]?.message ?? "Enter a valid amount paid.",
    };
  }
  if (invoiceNumber.length > 64) {
    return {
      success: false,
      message: "Invoice number must be 64 characters or fewer.",
    };
  }

  const manager = await getEngagementManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "update_engagement_billing",
    {
      p_business_id: manager.businessId,
      p_engagement_id: idResult.data,
      p_status: statusResult.data,
      p_amount_paid: amountResult.data,
      p_invoice_number: invoiceNumber || null,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message:
        error?.message ??
        "The engagement could not be updated. Please refresh and try again.",
    };
  }

  revalidateConsultingPaths();
  return { success: true, engagement: data };
}
