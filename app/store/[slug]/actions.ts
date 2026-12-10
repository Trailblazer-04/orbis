"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createRazorpayOrder,
  getRazorpayKeyId,
  isRazorpayConfigured,
  verifyRazorpayPaymentSignature,
} from "@/lib/payments/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { storefrontCheckoutSchema } from "@/lib/validations/ecommerce";

export type RazorpayCheckoutPayload = {
  keyId: string;
  razorpayOrderId: string;
  amountSubunits: number;
  currency: string;
  businessId: string;
  transactionId: string;
  transactionNumber: string;
  orderNumber: string;
  totalAmount: number;
};

export type StorefrontCheckoutResult =
  | {
      success: true;
      orderNumber: string;
      totalAmount: number;
      paymentStatus: string;
      status: string;
      duplicatePrevented: boolean;
      razorpayCheckout?: RazorpayCheckoutPayload;
      requiresSandboxVerification?: boolean;
      businessId?: string;
      transactionId?: string;
      transactionNumber?: string;
    }
  | { success: false; message: string };

const sandboxVerificationSchema = z.object({
  storeSlug: z.string().trim().min(3),
  businessId: z.string().uuid(),
  transactionId: z.string().uuid(),
  outcome: z.enum(["succeeded", "failed"]),
  failureReason: z.string().trim().max(300).optional(),
});

const razorpayVerifySchema = z.object({
  storeSlug: z.string().trim().min(3),
  businessId: z.string().uuid(),
  transactionId: z.string().uuid(),
  razorpayOrderId: z.string().trim().min(4),
  razorpayPaymentId: z.string().trim().min(4),
  razorpaySignature: z.string().trim().min(10),
});

const razorpayFailureSchema = z.object({
  storeSlug: z.string().trim().min(3),
  businessId: z.string().uuid(),
  transactionId: z.string().uuid(),
  razorpayPaymentId: z.string().trim().optional(),
  reason: z.string().trim().max(300).optional(),
});

export async function placeStorefrontOrderAction(
  input: unknown,
): Promise<StorefrontCheckoutResult> {
  const parsed = storefrontCheckoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ??
        "Please check your shipping and cart details.",
    };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("place_storefront_order", {
    p_store_slug: parsed.data.storeSlug,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_customer_name: parsed.data.customerName,
    p_customer_email: parsed.data.customerEmail,
    p_customer_phone: parsed.data.customerPhone,
    p_shipping_address: parsed.data.shippingAddress,
    p_shipping_method: parsed.data.shippingMethod,
    p_shipping_cost: parsed.data.shippingCost,
    p_payment_mode: parsed.data.paymentMode,
    p_items: parsed.data.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
  });

  if (error || !data || typeof data !== "object") {
    return {
      success: false,
      message:
        error?.message ?? "We could not complete your order. Please try again.",
    };
  }

  const result = data as {
    orderId?: string;
    orderNumber?: string;
    businessId?: string;
    totalAmount?: number;
    paymentStatus?: string;
    status?: string;
    transactionId?: string | null;
    transactionNumber?: string | null;
    provider?: "sandbox" | "razorpay";
    currency?: string;
    duplicatePrevented?: boolean;
  };

  let razorpayCheckout: RazorpayCheckoutPayload | undefined;
  let requiresSandboxVerification = false;

  if (
    parsed.data.paymentMode === "pay_now" &&
    result.transactionId &&
    result.businessId &&
    result.orderId
  ) {
    if (result.provider === "razorpay") {
      if (!isRazorpayConfigured()) {
        await admin.rpc("record_payment_transaction_status", {
          p_business_id: result.businessId,
          p_transaction_id: result.transactionId,
          p_next_status: "failed",
          p_failure_reason: "Razorpay credentials are not configured on server.",
        });
        return {
          success: false,
          message:
            "Razorpay online payments are not configured yet. Choose Cash on Delivery or contact the store.",
        };
      }

      try {
        const rzpOrder = await createRazorpayOrder({
          amount: Number(result.totalAmount ?? 0),
          currency: result.currency ?? "INR",
          receipt: result.transactionNumber ?? result.orderNumber ?? "ORD",
          notes: {
            business_id: result.businessId,
            order_id: result.orderId,
            transaction_id: result.transactionId,
          },
        });

        await admin
          .from("payment_transactions")
          .update({ provider_reference: rzpOrder.razorpayOrderId })
          .eq("id", result.transactionId)
          .eq("business_id", result.businessId);

        razorpayCheckout = {
          keyId: getRazorpayKeyId(),
          razorpayOrderId: rzpOrder.razorpayOrderId,
          amountSubunits: rzpOrder.amountSubunits,
          currency: rzpOrder.currency,
          businessId: result.businessId,
          transactionId: result.transactionId,
          transactionNumber: result.transactionNumber ?? "TXN",
          orderNumber: result.orderNumber ?? "ORD",
          totalAmount: Number(result.totalAmount ?? 0),
        };
      } catch (err) {
        const errorMessage =
          err instanceof Error
            ? err.message
            : "Could not initialize Razorpay checkout.";
        await admin.rpc("record_payment_transaction_status", {
          p_business_id: result.businessId,
          p_transaction_id: result.transactionId,
          p_next_status: "failed",
          p_failure_reason: errorMessage,
        });
        return {
          success: false,
          message: errorMessage,
        };
      }
    } else {
      requiresSandboxVerification = true;
    }
  }

  revalidatePath(`/store/${parsed.data.storeSlug}`);
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/fulfillment");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/storefront");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/ecommerce-analytics");

  return {
    success: true,
    orderNumber: result.orderNumber ?? "ORD",
    totalAmount: Number(result.totalAmount ?? 0),
    paymentStatus: result.paymentStatus ?? "unpaid",
    status: result.status ?? "pending",
    duplicatePrevented: Boolean(result.duplicatePrevented),
    razorpayCheckout,
    requiresSandboxVerification,
    businessId: result.businessId,
    transactionId: result.transactionId ?? undefined,
    transactionNumber: result.transactionNumber ?? undefined,
  };
}

async function assertPendingStorefrontTransaction(params: {
  admin: ReturnType<typeof createAdminClient>;
  storeSlug: string;
  businessId: string;
  transactionId: string;
  expectedProvider?: "sandbox" | "razorpay";
  expectedOrderRef?: string;
}) {
  const { data: store } = await params.admin
    .from("storefront_settings")
    .select("business_id")
    .eq("store_slug", params.storeSlug.toLowerCase())
    .eq("business_id", params.businessId)
    .eq("is_published", true)
    .maybeSingle();

  if (!store) {
    return "Storefront is unavailable or does not match this transaction.";
  }

  const { data: txn } = await params.admin
    .from("payment_transactions")
    .select("id, status, provider, provider_reference")
    .eq("id", params.transactionId)
    .eq("business_id", params.businessId)
    .maybeSingle();

  if (!txn) {
    return "Payment transaction not found.";
  }
  if (txn.status !== "pending") {
    return "This payment transaction has already been processed.";
  }
  if (params.expectedProvider && txn.provider !== params.expectedProvider) {
    return "Payment provider mismatch for this transaction.";
  }
  if (
    params.expectedOrderRef &&
    txn.provider_reference &&
    txn.provider_reference !== params.expectedOrderRef
  ) {
    return "Razorpay order reference mismatch.";
  }

  return null;
}

export async function verifyRazorpayCheckoutAction(input: unknown): Promise<{
  success: boolean;
  message: string;
}> {
  const parsed = razorpayVerifySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Invalid Razorpay payment payload." };
  }

  const valid = verifyRazorpayPaymentSignature({
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: parsed.data.razorpayPaymentId,
    razorpaySignature: parsed.data.razorpaySignature,
  });

  if (!valid) {
    return {
      success: false,
      message: "Razorpay payment signature verification failed.",
    };
  }

  const admin = createAdminClient();
  const validationError = await assertPendingStorefrontTransaction({
    admin,
    storeSlug: parsed.data.storeSlug,
    businessId: parsed.data.businessId,
    transactionId: parsed.data.transactionId,
    expectedProvider: "razorpay",
    expectedOrderRef: parsed.data.razorpayOrderId,
  });
  if (validationError) {
    return { success: false, message: validationError };
  }

  const { error } = await admin.rpc("record_payment_transaction_status", {
    p_business_id: parsed.data.businessId,
    p_transaction_id: parsed.data.transactionId,
    p_next_status: "succeeded",
    p_provider_reference: parsed.data.razorpayPaymentId,
    p_event_id: `rzp_checkout_${parsed.data.razorpayPaymentId}`,
    p_event_type: "payment.captured",
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not record Razorpay payment.",
    };
  }

  revalidatePath(`/store/${parsed.data.storeSlug}`);
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/storefront");
  revalidatePath("/dashboard/ecommerce-analytics");

  return { success: true, message: "Razorpay payment verified!" };
}

export async function recordRazorpayFailureAction(input: unknown): Promise<{
  success: boolean;
  message: string;
}> {
  const parsed = razorpayFailureSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Invalid payment failure payload." };
  }

  const admin = createAdminClient();
  const validationError = await assertPendingStorefrontTransaction({
    admin,
    storeSlug: parsed.data.storeSlug,
    businessId: parsed.data.businessId,
    transactionId: parsed.data.transactionId,
    expectedProvider: "razorpay",
  });
  if (validationError) {
    return { success: false, message: validationError };
  }

  const { error } = await admin.rpc("record_payment_transaction_status", {
    p_business_id: parsed.data.businessId,
    p_transaction_id: parsed.data.transactionId,
    p_next_status: "failed",
    p_provider_reference: parsed.data.razorpayPaymentId ?? null,
    p_failure_reason:
      parsed.data.reason ?? "Payment failed in Razorpay Checkout.",
    p_event_id: parsed.data.razorpayPaymentId
      ? `rzp_fail_${parsed.data.razorpayPaymentId}`
      : null,
    p_event_type: "payment.failed",
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not record Razorpay failure.",
    };
  }

  revalidatePath(`/store/${parsed.data.storeSlug}`);
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/payments");

  return { success: true, message: "Payment failure recorded." };
}

export async function completeSandboxPaymentAction(input: unknown): Promise<{
  success: boolean;
  paymentStatus?: string;
  message: string;
}> {
  const parsed = sandboxVerificationSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Invalid payment verification request." };
  }

  const admin = createAdminClient();
  const validationError = await assertPendingStorefrontTransaction({
    admin,
    storeSlug: parsed.data.storeSlug,
    businessId: parsed.data.businessId,
    transactionId: parsed.data.transactionId,
    expectedProvider: "sandbox",
  });
  if (validationError) {
    return { success: false, message: validationError };
  }

  const eventId = `sandbox_${parsed.data.transactionId}_${parsed.data.outcome}`;
  const { error } = await admin.rpc("record_payment_transaction_status", {
    p_business_id: parsed.data.businessId,
    p_transaction_id: parsed.data.transactionId,
    p_next_status: parsed.data.outcome,
    p_provider_reference: `sbx_${parsed.data.transactionId.slice(0, 12)}`,
    p_failure_reason:
      parsed.data.outcome === "failed"
        ? parsed.data.failureReason ?? "Card declined in sandbox test."
        : null,
    p_event_id: eventId,
    p_event_type:
      parsed.data.outcome === "succeeded"
        ? "sandbox.payment_succeeded"
        : "sandbox.payment_failed",
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Payment verification failed.",
    };
  }

  revalidatePath(`/store/${parsed.data.storeSlug}`);
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/storefront");
  revalidatePath("/dashboard/ecommerce-analytics");

  return {
    success: true,
    paymentStatus: parsed.data.outcome === "succeeded" ? "paid" : "unpaid",
    message:
      parsed.data.outcome === "succeeded"
        ? "Payment verified and order confirmed!"
        : "Payment failed. Order remains unpaid.",
  };
}
