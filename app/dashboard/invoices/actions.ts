"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  engagementInvoiceSchema,
  invoiceIdSchema,
  type EngagementInvoice,
} from "@/lib/validations/consulting";

export type InvoiceActionResult =
  | { success: true; invoice?: EngagementInvoice; message?: string }
  | { success: false; message: string };

const paymentAmountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

async function getInvoiceManager() {
  const context = await getActiveBusinessContext("invoices");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage invoices.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage invoices.",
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
      error: "Invoices is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage invoices.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateInvoicePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/invoices");
  revalidatePath("/dashboard/engagements");
  revalidatePath("/dashboard/customers");
}

export async function saveEngagementInvoiceAction(
  invoiceId: string | null,
  formData: FormData,
): Promise<InvoiceActionResult> {
  let validatedId: string | null = null;
  if (invoiceId !== null) {
    const idResult = invoiceIdSchema.safeParse(invoiceId);
    if (!idResult.success) {
      return { success: false, message: "Invalid invoice." };
    }
    validatedId = idResult.data;
  }

  const parsed = engagementInvoiceSchema.safeParse({
    engagementId: formData.get("engagementId"),
    invoiceNumber: formData.get("invoiceNumber"),
    title: formData.get("title"),
    amount: formData.get("amount"),
    amountPaid: formData.get("amountPaid") ?? "0",
    issueDate: formData.get("issueDate"),
    dueDate: formData.get("dueDate"),
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid invoice details.",
    };
  }

  const manager = await getInvoiceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "save_engagement_invoice",
    {
      p_business_id: manager.businessId,
      p_invoice_id: validatedId,
      p_engagement_id: parsed.data.engagementId,
      p_invoice_number: parsed.data.invoiceNumber,
      p_title: parsed.data.title,
      p_amount: parsed.data.amount,
      p_amount_paid: parsed.data.amountPaid,
      p_issue_date: parsed.data.issueDate,
      p_due_date: parsed.data.dueDate,
      p_notes: parsed.data.notes,
    },
  );

  if (error || !data) {
    if (error?.code === "23505") {
      return {
        success: false,
        message: "That invoice number is already in use for this business.",
      };
    }
    return {
      success: false,
      message: error?.message ?? "Could not save invoice. Please try again.",
    };
  }

  revalidateInvoicePaths();
  return { success: true, invoice: data };
}

export async function recordInvoicePaymentAction(
  invoiceId: string,
  formData: FormData,
): Promise<InvoiceActionResult> {
  const idResult = invoiceIdSchema.safeParse(invoiceId);
  if (!idResult.success) {
    return { success: false, message: "Invalid invoice." };
  }

  const amountResult = paymentAmountSchema.safeParse(formData.get("amountPaid"));
  if (!amountResult.success) {
    return {
      success: false,
      message:
        amountResult.error.issues[0]?.message ?? "Enter a valid payment amount.",
    };
  }

  const manager = await getInvoiceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "record_invoice_payment",
    {
      p_business_id: manager.businessId,
      p_invoice_id: idResult.data,
      p_amount_paid: amountResult.data,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not record payment.",
    };
  }

  revalidateInvoicePaths();
  return { success: true, invoice: data };
}

export async function deleteEngagementInvoiceAction(
  invoiceId: string,
): Promise<InvoiceActionResult> {
  const idResult = invoiceIdSchema.safeParse(invoiceId);
  if (!idResult.success) {
    return { success: false, message: "Invalid invoice." };
  }

  const manager = await getInvoiceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("engagement_invoices")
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
      message: "This invoice could not be found.",
    };
  }

  revalidateInvoicePaths();
  return { success: true };
}
