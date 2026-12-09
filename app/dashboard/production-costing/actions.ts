"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { productionCostEntrySchema } from "@/lib/validations/manufacturing";

export type CostingActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid cost entry.");

async function getCostingManager() {
  const context = await getActiveBusinessContext("production-costing");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage production costing.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage production costing.",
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
      error: "Production Costing is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can record or remove production costs.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
    userId: context.user.id,
  };
}

function revalidateCostingPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/production-costing");
  revalidatePath("/dashboard/production");
}

export async function addProductionCostEntryAction(
  formData: FormData,
): Promise<CostingActionResult> {
  const parsed = productionCostEntrySchema.safeParse({
    productionOrderId: formData.get("productionOrderId"),
    costType: formData.get("costType"),
    description: formData.get("description"),
    hours: formData.get("hours") ?? "0",
    rate: formData.get("rate") ?? "0",
    amount: formData.get("amount"),
    workerId: formData.get("workerId") ?? "",
    machineId: formData.get("machineId") ?? "",
    incurredAt: formData.get("incurredAt"),
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid production cost details.",
    };
  }

  const manager = await getCostingManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase
    .from("production_cost_entries")
    .insert({
      business_id: manager.businessId,
      production_order_id: parsed.data.productionOrderId,
      cost_type: parsed.data.costType,
      description: parsed.data.description,
      hours: parsed.data.hours,
      rate: parsed.data.rate,
      amount: parsed.data.amount,
      worker_id: parsed.data.workerId,
      machine_id: parsed.data.machineId,
      incurred_at: parsed.data.incurredAt,
      created_by: manager.userId,
    });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not record production cost entry.",
    };
  }

  revalidateCostingPaths();
  return { success: true, message: "Production cost recorded." };
}

export async function deleteProductionCostEntryAction(
  entryId: string,
): Promise<CostingActionResult> {
  const idCheck = uuidSchema.safeParse(entryId);
  if (!idCheck.success) {
    return { success: false, message: "Choose a valid cost entry." };
  }

  const manager = await getCostingManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase
    .from("production_cost_entries")
    .delete()
    .eq("id", idCheck.data)
    .eq("business_id", manager.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not delete production cost entry.",
    };
  }

  revalidateCostingPaths();
  return { success: true, message: "Cost entry removed." };
}
