"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  assignOrderServiceSchema,
  restaurantServiceConfigSchema,
} from "@/lib/validations/restaurant";

export type RestaurantServiceActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

async function getRestaurantServiceContext(adminOnly = false) {
  const context = await getActiveBusinessContext("restaurant-services");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage restaurant services.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage restaurant services.",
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
      error: "Service Channels is not enabled for this workspace.",
    };
  }
  if (
    adminOnly &&
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can configure service channels.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateServicePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/restaurant-services");
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/kitchen");
  revalidatePath("/dashboard/tables");
}

export async function saveRestaurantServiceConfigAction(
  formData: FormData,
): Promise<RestaurantServiceActionResult> {
  const parsed = restaurantServiceConfigSchema.safeParse({
    serviceType: formData.get("serviceType"),
    isEnabled: formData.get("isEnabled") === "true",
    defaultPrepMinutes: formData.get("defaultPrepMinutes") ?? "15",
    serviceFee: formData.get("serviceFee") ?? "0",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid service configuration.",
    };
  }

  const ctx = await getRestaurantServiceContext(true);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase
    .from("restaurant_service_configs")
    .upsert(
      {
        business_id: ctx.businessId,
        service_type: parsed.data.serviceType,
        is_enabled: parsed.data.isEnabled,
        default_prep_minutes: parsed.data.defaultPrepMinutes,
        service_fee: parsed.data.serviceFee,
        notes: parsed.data.notes,
      },
      { onConflict: "business_id,service_type" },
    );

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not save service configuration.",
    };
  }

  revalidateServicePaths();
  return { success: true, message: "Service configuration saved." };
}

export async function assignOrderServiceAction(
  formData: FormData,
): Promise<RestaurantServiceActionResult> {
  const parsed = assignOrderServiceSchema.safeParse({
    orderId: formData.get("orderId"),
    serviceType: formData.get("serviceType"),
    deliveryAddress: formData.get("deliveryAddress") ?? "",
    serviceFee: formData.get("serviceFee") ?? "0",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid order service details.",
    };
  }

  const ctx = await getRestaurantServiceContext(false);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase
    .from("orders")
    .update({
      service_type: parsed.data.serviceType,
      delivery_address:
        parsed.data.serviceType === "delivery"
          ? parsed.data.deliveryAddress
          : null,
      service_fee: parsed.data.serviceFee,
    })
    .eq("id", parsed.data.orderId)
    .eq("business_id", ctx.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update order service channel.",
    };
  }

  revalidateServicePaths();
  return { success: true, message: "Order service channel updated." };
}
