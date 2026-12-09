"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  orderIdSchema,
  orderSchema,
  orderStatusSchema,
  type OrderActionResult,
} from "@/lib/validations/order";

const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

async function getOrderManager() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "Your session has expired. Sign in again to manage orders.",
    } as const;
  }

  const { data: membership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return { error: membershipError.message } as const;
  }
  if (!membership) {
    return { error: "You need a business workspace to manage orders." } as const;
  }
  if (membership.role !== "owner" && membership.role !== "admin") {
    return {
      error: "Only business owners and admins can manage orders.",
    } as const;
  }

  return { supabase, businessId: membership.business_id } as const;
}

function parseOrder(formData: FormData) {
  const rawItems = formData.get("items");
  if (typeof rawItems !== "string") {
    return {
      success: false as const,
      message: "Add at least one product to the order.",
    };
  }

  let items: unknown;
  try {
    items = JSON.parse(rawItems);
  } catch {
    return {
      success: false as const,
      message: "Order items could not be read. Please review the products.",
    };
  }

  const parsed = orderSchema.safeParse({
    customerId: formData.get("customerId"),
    items,
    discountAmount: formData.get("discountAmount"),
    amountPaid: formData.get("amountPaid"),
    orderDate: formData.get("orderDate"),
  });

  if (!parsed.success) {
    const fieldErrors: NonNullable<
      Extract<OrderActionResult, { success: false }>["fieldErrors"]
    > = {};

    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === "items" || typeof field === "number" || field === undefined) {
        fieldErrors.items ??= issue.message;
        continue;
      }
      if (
        (field === "customerId" ||
          field === "discountAmount" ||
          field === "amountPaid" ||
          field === "orderDate") &&
        !fieldErrors[field]
      ) {
        fieldErrors[field] = issue.message;
      }
    }

    return { success: false as const, fieldErrors };
  }

  return { success: true as const, data: parsed.data };
}

function getActionError(message: string): OrderActionResult {
  if (message.includes("Insufficient stock")) {
    return {
      success: false,
      message: `${message} Update the quantities or check inventory, then try again.`,
    };
  }

  if (message.includes("already been confirmed") || message.includes("Only pending orders")) {
    return {
      success: false,
      message: "This order changed and can no longer be edited. Refresh the page and try again.",
    };
  }

  return { success: false, message };
}

function revalidateOrderData() {
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/inventory");
}

export async function saveOrder(
  orderId: string | null,
  formData: FormData,
): Promise<OrderActionResult> {
  let validatedOrderId: string | null = null;
  if (orderId !== null) {
    const idResult = orderIdSchema.safeParse(orderId);
    if (!idResult.success) {
      return { success: false, message: "Invalid order." };
    }
    validatedOrderId = idResult.data;
  }

  const parsed = parseOrder(formData);
  if (!parsed.success) {
    if ("message" in parsed && typeof parsed.message === "string") {
      return { success: false, message: parsed.message };
    }
    return {
      success: false,
      message: "Please correct the highlighted order details.",
      fieldErrors: parsed.fieldErrors,
    };
  }

  const manager = await getOrderManager();
  if ("error" in manager && typeof manager.error === "string") {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_order", {
    p_business_id: manager.businessId,
    p_order_id: validatedOrderId,
    p_customer_id: parsed.data.customerId,
    p_items: parsed.data.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
    p_discount_amount: parsed.data.discountAmount,
    p_amount_paid: parsed.data.amountPaid,
    p_order_date: parsed.data.orderDate,
  });

  if (error) {
    return getActionError(error.message);
  }
  if (!data) {
    return {
      success: false,
      message: "The order could not be saved. Please try again.",
    };
  }

  revalidateOrderData();
  return { success: true, order: data };
}

export async function changeOrderStatus(
  orderId: string,
  formData: FormData,
): Promise<OrderActionResult> {
  const idResult = orderIdSchema.safeParse(orderId);
  if (!idResult.success) {
    return { success: false, message: "Invalid order." };
  }

  const statusResult = orderStatusSchema.safeParse(formData.get("status"));
  const amountResult = amountSchema.safeParse(formData.get("amountPaid"));
  if (!statusResult.success) {
    return {
      success: false,
      message: statusResult.error.issues[0]?.message ??
        "Choose a valid order status.",
    };
  }
  if (!amountResult.success) {
    return {
      success: false,
      message: amountResult.error.issues[0]?.message ??
        "Enter a valid amount paid.",
    };
  }

  const manager = await getOrderManager();
  if ("error" in manager && typeof manager.error === "string") {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("update_order_status", {
    p_business_id: manager.businessId,
    p_order_id: idResult.data,
    p_status: statusResult.data,
    p_amount_paid: amountResult.data,
  });

  if (error) {
    return getActionError(error.message);
  }
  if (!data) {
    return {
      success: false,
      message: "The order could not be updated. Please refresh and try again.",
    };
  }

  revalidateOrderData();
  return { success: true, order: data };
}
