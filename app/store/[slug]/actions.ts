"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { storefrontCheckoutSchema } from "@/lib/validations/ecommerce";

export type StorefrontCheckoutResult =
  | {
      success: true;
      orderNumber: string;
      totalAmount: number;
      paymentStatus: string;
      status: string;
      duplicatePrevented: boolean;
    }
  | { success: false; message: string };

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
    orderNumber?: string;
    totalAmount?: number;
    paymentStatus?: string;
    status?: string;
    duplicatePrevented?: boolean;
  };

  revalidatePath(`/store/${parsed.data.storeSlug}`);
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/fulfillment");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/storefront");
  revalidatePath("/dashboard/ecommerce-analytics");

  return {
    success: true,
    orderNumber: result.orderNumber ?? "ORD",
    totalAmount: Number(result.totalAmount ?? 0),
    paymentStatus: result.paymentStatus ?? "pending",
    status: result.status ?? "pending",
    duplicatePrevented: Boolean(result.duplicatePrevented),
  };
}
