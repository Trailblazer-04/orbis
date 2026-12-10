"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  createRazorpayRefund,
  isRazorpayConfigured,
} from "@/lib/payments/razorpay";
import {
  createReturnSchema,
  returnStatusSchema,
  type ReturnStatus,
} from "@/lib/validations/ecommerce";

export type ReturnActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid return.");

async function getReturnsManager() {
  const context = await getActiveBusinessContext("returns");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage returns.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage returns.",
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
      error: "Returns & Refunds is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage returns and refunds.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateReturnsPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/returns");
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/ecommerce-analytics");
}

export async function createOrderReturnAction(
  formData: FormData,
): Promise<ReturnActionResult> {
  let rawItems: unknown = [];
  try {
    rawItems = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { success: false, message: "Invalid return items." };
  }

  const parsed = createReturnSchema.safeParse({
    orderId: formData.get("orderId"),
    reason: formData.get("reason"),
    refundAmount: formData.get("refundAmount") ?? "0",
    restockInventory: formData.get("restockInventory") === "true",
    notes: formData.get("notes") ?? "",
    items: rawItems,
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid return details.",
    };
  }

  const manager = await getReturnsManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.rpc("create_order_return", {
    p_business_id: manager.businessId,
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
    p_refund_amount: parsed.data.refundAmount,
    p_restock_inventory: parsed.data.restockInventory,
    p_notes: parsed.data.notes,
    p_items: parsed.data.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not create return request.",
    };
  }

  revalidateReturnsPaths();
  return { success: true, message: "Return request created." };
}

export async function transitionOrderReturnAction(
  returnId: string,
  nextStatus: ReturnStatus,
): Promise<ReturnActionResult> {
  const idCheck = uuidSchema.safeParse(returnId);
  const statusCheck = returnStatusSchema.safeParse(nextStatus);
  if (!idCheck.success || !statusCheck.success) {
    return { success: false, message: "Invalid return status update." };
  }

  const manager = await getReturnsManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data: updatedReturn, error } = await manager.supabase.rpc(
    "transition_order_return",
    {
      p_business_id: manager.businessId,
      p_return_id: idCheck.data,
      p_next_status: statusCheck.data,
    },
  );

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update return status.",
    };
  }

  if (statusCheck.data === "refunded" && updatedReturn) {
    const { data: txn } = await manager.supabase
      .from("payment_transactions")
      .select("*")
      .eq("business_id", manager.businessId)
      .eq("order_id", updatedReturn.order_id)
      .in("status", ["succeeded", "partially_refunded"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (txn) {
      const remaining = Math.max(
        0,
        Number(txn.amount) - Number(txn.refunded_amount),
      );
      const refundAmt = Math.min(remaining, Number(updatedReturn.refund_amount));
      if (refundAmt > 0) {
        if (
          txn.provider === "razorpay" &&
          txn.provider_reference?.startsWith("pay_") &&
          isRazorpayConfigured()
        ) {
          try {
            await createRazorpayRefund({
              paymentId: txn.provider_reference,
              amount: refundAmt,
            });
          } catch (err) {
            revalidateReturnsPaths();
            return {
              success: false,
              message:
                err instanceof Error
                  ? `Return marked refunded, but Razorpay gateway refund failed: ${err.message}. Retry the refund in Payments.`
                  : "Return marked refunded, but Razorpay gateway refund failed. Retry in Payments.",
            };
          }
        }
        await manager.supabase.rpc("record_payment_transaction_status", {
          p_business_id: manager.businessId,
          p_transaction_id: txn.id,
          p_next_status:
            refundAmt >= remaining ? "refunded" : "partially_refunded",
          p_refund_amount: refundAmt,
        });
      }
    }
  }

  revalidateReturnsPaths();
  return {
    success: true,
    message:
      statusCheck.data === "refunded"
        ? "Return refunded and inventory updated if configured."
        : "Return status updated.",
  };
}
