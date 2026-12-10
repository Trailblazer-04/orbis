"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  createRazorpayRefund,
  isRazorpayConfigured,
} from "@/lib/payments/razorpay";
import { paymentGatewayConfigSchema } from "@/lib/validations/ecommerce";

export type PaymentActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid transaction.");

async function getPaymentsManager() {
  const context = await getActiveBusinessContext("payments");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage payments.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage payments.",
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
      error: "Payments & Gateway is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage payment settings and refunds.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidatePaymentPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/returns");
  revalidatePath("/dashboard/ecommerce-analytics");
  revalidatePath("/dashboard/storefront");
}

export async function savePaymentGatewayConfigAction(
  formData: FormData,
): Promise<PaymentActionResult> {
  const parsed = paymentGatewayConfigSchema.safeParse({
    provider: formData.get("provider"),
    isEnabled: formData.get("isEnabled") === "true",
    currency: formData.get("currency") ?? "INR",
    sandboxMode: formData.get("sandboxMode") === "true",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid payment configuration.",
    };
  }

  const manager = await getPaymentsManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase
    .from("payment_gateway_configs")
    .upsert(
      {
        business_id: manager.businessId,
        provider: parsed.data.provider,
        is_enabled: parsed.data.isEnabled,
        currency: parsed.data.currency,
        sandbox_mode: parsed.data.sandboxMode,
      },
      { onConflict: "business_id" },
    );

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not save payment configuration.",
    };
  }

  revalidatePaymentPaths();
  return { success: true, message: "Payment gateway settings saved." };
}

export async function processPaymentTransactionAction(
  transactionId: string,
  action: "capture" | "fail" | "refund",
  refundAmount?: number,
  failureReason?: string,
): Promise<PaymentActionResult> {
  const idCheck = uuidSchema.safeParse(transactionId);
  if (!idCheck.success) {
    return { success: false, message: "Choose a valid transaction." };
  }

  const manager = await getPaymentsManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data: txn, error: fetchError } = await manager.supabase
    .from("payment_transactions")
    .select("*")
    .eq("id", idCheck.data)
    .eq("business_id", manager.businessId)
    .maybeSingle();

  if (fetchError || !txn) {
    return { success: false, message: "Payment transaction not found." };
  }

  if (action === "refund") {
    const remaining = Math.max(
      0,
      Number(txn.amount) - Number(txn.refunded_amount),
    );
    const amountToRefund =
      typeof refundAmount === "number" && refundAmount > 0
        ? Math.min(remaining, refundAmount)
        : remaining;

    if (amountToRefund <= 0) {
      return { success: false, message: "Transaction is already fully refunded." };
    }

    if (
      txn.provider === "razorpay" &&
      txn.provider_reference?.startsWith("pay_") &&
      isRazorpayConfigured()
    ) {
      try {
        await createRazorpayRefund({
          paymentId: txn.provider_reference,
          amount: amountToRefund,
        });
      } catch (err) {
        return {
          success: false,
          message:
            err instanceof Error ? err.message : "Razorpay refund failed.",
        };
      }
    }

    const { error } = await manager.supabase.rpc(
      "record_payment_transaction_status",
      {
        p_business_id: manager.businessId,
        p_transaction_id: txn.id,
        p_next_status:
          amountToRefund >= remaining ? "refunded" : "partially_refunded",
        p_refund_amount: amountToRefund,
      },
    );

    if (error) {
      return {
        success: false,
        message: error.message ?? "Could not record refund.",
      };
    }

    revalidatePaymentPaths();
    return { success: true, message: "Refund processed and order updated." };
  }

  const nextStatus = action === "capture" ? "succeeded" : "failed";
  const { error } = await manager.supabase.rpc(
    "record_payment_transaction_status",
    {
      p_business_id: manager.businessId,
      p_transaction_id: txn.id,
      p_next_status: nextStatus,
      p_provider_reference:
        txn.provider_reference ??
        (action === "capture" ? `sbx_${txn.id.slice(0, 12)}` : null),
      p_failure_reason:
        action === "fail"
          ? failureReason ?? "Declined in sandbox verification"
          : null,
    },
  );

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update payment status.",
    };
  }

  revalidatePaymentPaths();
  return {
    success: true,
    message:
      action === "capture"
        ? "Payment verified and order marked paid."
        : "Payment marked failed.",
  };
}
