"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  orderIdSchema,
  orderSchema,
  orderStatusSchema,
  type OrderActionResult,
} from "@/lib/validations/order";
import { restaurantServiceTypeSchema } from "@/lib/validations/restaurant";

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
  const context = await getActiveBusinessContext("orders");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage orders.",
    } as const;
  }
  if (context.status === "no-business") {
    return { error: "You need a business workspace to manage orders." } as const;
  }
  if (context.status === "error") {
    return { error: context.error.message } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Orders is not enabled for this workspace." } as const;
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can manage orders.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
    enabledModuleKeys: context.enabledModuleKeys,
  } as const;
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
  revalidatePath("/dashboard/kitchen");
  revalidatePath("/dashboard/tables");
  revalidatePath("/dashboard/restaurant-services");
  revalidatePath("/dashboard/restaurant-analytics");
  revalidatePath("/dashboard/fulfillment");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/returns");
  revalidatePath("/dashboard/ecommerce-analytics");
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

  let savedOrder = data;
  if (manager.enabledModuleKeys.includes("restaurant-services")) {
    const rawServiceType = formData.get("serviceType");
    const parsedServiceType = restaurantServiceTypeSchema.safeParse(rawServiceType);
    const serviceType = parsedServiceType.success
      ? parsedServiceType.data
      : data.service_type ?? "dine_in";
    const rawAddress = String(formData.get("deliveryAddress") ?? "").trim();
    const deliveryAddress =
      serviceType === "delivery" && rawAddress ? rawAddress.slice(0, 300) : null;

    const { data: updatedOrder } = await manager.supabase
      .from("orders")
      .update({
        service_type: serviceType,
        delivery_address: deliveryAddress,
      })
      .eq("id", data.id)
      .eq("business_id", manager.businessId)
      .select("*")
      .single();

    if (updatedOrder) {
      savedOrder = updatedOrder;
    }
  }

  revalidateOrderData();
  return { success: true, order: savedOrder };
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

  if (
    statusResult.data === "cancelled" &&
    manager.enabledModuleKeys.includes("fulfillment")
  ) {
    await manager.supabase
      .from("order_shipments")
      .update({
        status: "failed",
        notes: "Order cancelled before dispatch.",
      })
      .eq("business_id", manager.businessId)
      .eq("order_id", idResult.data)
      .in("status", ["unfulfilled", "packed"]);
  }

  if (
    statusResult.data === "cancelled" &&
    manager.enabledModuleKeys.includes("payments")
  ) {
    const { data: pendingTxns } = await manager.supabase
      .from("payment_transactions")
      .select("id")
      .eq("business_id", manager.businessId)
      .eq("order_id", idResult.data)
      .eq("status", "pending");

    for (const txn of pendingTxns ?? []) {
      await manager.supabase.rpc("record_payment_transaction_status", {
        p_business_id: manager.businessId,
        p_transaction_id: txn.id,
        p_next_status: "failed",
        p_failure_reason: "Order cancelled.",
      });
    }
  }

  revalidateOrderData();
  return { success: true, order: data };
}
