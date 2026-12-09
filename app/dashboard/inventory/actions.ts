"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  inventoryAdjustmentSchema,
  type InventoryActionResult,
} from "@/lib/validations/inventory";

async function getInventoryManager() {
  const context = await getActiveBusinessContext("inventory");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage inventory.",
    } as const;
  }
  if (context.status === "no-business") {
    return { error: "You need a business workspace to manage inventory." } as const;
  }
  if (context.status === "error") {
    return { error: context.error.message } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Inventory is not enabled for this workspace." } as const;
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can adjust inventory.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
  } as const;
}

export async function adjustInventory(
  formData: FormData,
): Promise<InventoryActionResult> {
  const parsed = inventoryAdjustmentSchema.safeParse({
    productId: formData.get("productId"),
    movementType: formData.get("movementType"),
    direction: formData.get("direction"),
    quantity: formData.get("quantity"),
    reason: formData.get("reason"),
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid stock adjustment details.",
    };
  }

  const manager = await getInventoryManager();
  if ("error" in manager && typeof manager.error === "string") {
    return { success: false, message: manager.error };
  }

  const changeQuantity =
    parsed.data.movementType === "stock_received" ||
    parsed.data.direction === "increase"
      ? parsed.data.quantity
      : -parsed.data.quantity;

  const { data, error } = await manager.supabase.rpc("adjust_product_stock", {
    p_business_id: manager.businessId,
    p_product_id: parsed.data.productId,
    p_change_quantity: changeQuantity,
    p_movement_type: parsed.data.movementType,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return {
      success: false,
      message: "Inventory could not be updated. Please refresh and try again.",
    };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/orders");
  return { success: true, product: data };
}
