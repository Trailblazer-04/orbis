"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  productionOrderIdSchema,
  productionOrderSchema,
  productionStatusSchema,
  type ProductionOrder,
} from "@/lib/validations/manufacturing";

export type ProductionActionResult =
  | { success: true; order?: ProductionOrder; message?: string }
  | { success: false; message: string };

async function getProductionManager() {
  const context = await getActiveBusinessContext("production");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage production.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage production.",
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
      error: "Production Orders is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage production orders.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateProductionPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/production");
  revalidatePath("/dashboard/bom");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/inventory");
}

export async function createProductionOrderAction(
  formData: FormData,
): Promise<ProductionActionResult> {
  const parsed = productionOrderSchema.safeParse({
    productId: formData.get("productId"),
    quantityToProduce: formData.get("quantityToProduce"),
    deadline: formData.get("deadline"),
    assignedTo: formData.get("assignedTo") ?? "",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid production order details.",
    };
  }

  const manager = await getProductionManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "create_production_order",
    {
      p_business_id: manager.businessId,
      p_product_id: parsed.data.productId,
      p_quantity: parsed.data.quantityToProduce,
      p_deadline: parsed.data.deadline,
      p_assigned_to: parsed.data.assignedTo,
      p_notes: parsed.data.notes,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not create production order.",
    };
  }

  revalidateProductionPaths();
  return {
    success: true,
    order: data,
    message: `Production order ${data.order_number} created.`,
  };
}

export async function transitionProductionOrderAction(
  orderId: string,
  nextStatus: string,
): Promise<ProductionActionResult> {
  const idResult = productionOrderIdSchema.safeParse(orderId);
  const statusResult = productionStatusSchema.safeParse(nextStatus);
  if (!idResult.success || !statusResult.success) {
    return { success: false, message: "Invalid production order or status." };
  }

  const manager = await getProductionManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "transition_production_order",
    {
      p_business_id: manager.businessId,
      p_order_id: idResult.data,
      p_next_status: statusResult.data,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not update production order.",
    };
  }

  revalidateProductionPaths();
  return {
    success: true,
    order: data,
    message:
      statusResult.data === "in_progress"
        ? `Production started for ${data.order_number} and raw materials consumed.`
        : statusResult.data === "completed"
          ? `Production completed for ${data.order_number} and finished goods added to inventory.`
          : `Production order ${data.order_number} cancelled.`,
  };
}
