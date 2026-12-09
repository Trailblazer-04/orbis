"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { upsertShipmentSchema } from "@/lib/validations/ecommerce";

export type FulfillmentActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

async function getFulfillmentManager() {
  const context = await getActiveBusinessContext("fulfillment");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage shipments.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage shipments.",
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
      error: "Shipping & Fulfillment is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage shipments.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateFulfillmentPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/fulfillment");
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/ecommerce-analytics");
}

export async function upsertShipmentAction(
  formData: FormData,
): Promise<FulfillmentActionResult> {
  const parsed = upsertShipmentSchema.safeParse({
    orderId: formData.get("orderId"),
    carrier: formData.get("carrier"),
    trackingNumber: formData.get("trackingNumber") ?? "",
    shippingMethod: formData.get("shippingMethod"),
    shippingAddress: formData.get("shippingAddress"),
    shippingCost: formData.get("shippingCost") ?? "0",
    status: formData.get("status"),
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid shipment details.",
    };
  }

  const manager = await getFulfillmentManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.rpc("upsert_order_shipment", {
    p_business_id: manager.businessId,
    p_order_id: parsed.data.orderId,
    p_carrier: parsed.data.carrier,
    p_tracking_number: parsed.data.trackingNumber,
    p_shipping_method: parsed.data.shippingMethod,
    p_shipping_address: parsed.data.shippingAddress,
    p_shipping_cost: parsed.data.shippingCost,
    p_status: parsed.data.status,
    p_notes: parsed.data.notes,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not save shipment details.",
    };
  }

  revalidateFulfillmentPaths();
  return { success: true, message: "Shipment updated and order synced." };
}
