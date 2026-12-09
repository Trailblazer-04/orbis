"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { qualityInspectionSchema } from "@/lib/validations/manufacturing";

export type QualityControlActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

async function getQualityControlManager() {
  const context = await getActiveBusinessContext("quality-control");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage quality control.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage quality control.",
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
      error: "Quality Control is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can record quality inspections.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateQualityControlPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/quality-control");
  revalidatePath("/dashboard/production");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/inventory");
}

export async function recordQualityInspectionAction(
  formData: FormData,
): Promise<QualityControlActionResult> {
  const parsed = qualityInspectionSchema.safeParse({
    productionOrderId: formData.get("productionOrderId"),
    acceptedQuantity: formData.get("acceptedQuantity"),
    rejectedQuantity: formData.get("rejectedQuantity"),
    decision: formData.get("decision"),
    defectNotes: formData.get("defectNotes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid inspection details.",
    };
  }

  if (parsed.data.acceptedQuantity + parsed.data.rejectedQuantity <= 0) {
    return {
      success: false,
      message: "Total inspected quantity (accepted + rejected) must be greater than 0.",
    };
  }

  const manager = await getQualityControlManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.rpc("record_quality_inspection", {
    p_business_id: manager.businessId,
    p_production_order_id: parsed.data.productionOrderId,
    p_accepted_quantity: parsed.data.acceptedQuantity,
    p_rejected_quantity: parsed.data.rejectedQuantity,
    p_decision: parsed.data.decision,
    p_defect_notes: parsed.data.defectNotes,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not record quality inspection.",
    };
  }

  revalidateQualityControlPaths();
  return {
    success: true,
    message: "Quality inspection recorded.",
  };
}
