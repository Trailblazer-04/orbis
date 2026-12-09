"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  bomSchema,
  type BillOfMaterials,
} from "@/lib/validations/manufacturing";

export type BomActionResult =
  | { success: true; bom?: BillOfMaterials }
  | { success: false; message: string };

async function getBomManager() {
  const context = await getActiveBusinessContext("bom");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage BOMs.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage BOMs.",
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
      error: "Bill of Materials is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage bills of materials.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

export async function saveBomAction(formData: FormData): Promise<BomActionResult> {
  let rawItems: unknown;
  try {
    rawItems = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { success: false, message: "Could not read BOM materials." };
  }

  const parsed = bomSchema.safeParse({
    productId: formData.get("productId"),
    notes: formData.get("notes") ?? "",
    items: rawItems,
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid BOM details.",
    };
  }

  const manager = await getBomManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_bill_of_materials", {
    p_business_id: manager.businessId,
    p_product_id: parsed.data.productId,
    p_notes: parsed.data.notes,
    p_items: parsed.data.items.map((item) => ({
      material_id: item.materialId,
      quantity_per_unit: item.quantityPerUnit,
      unit_label: item.unitLabel,
    })),
  });

  if (error || !data) {
    return {
      success: false,
      message: error?.message ?? "Could not save Bill of Materials.",
    };
  }

  revalidatePath("/dashboard/bom");
  revalidatePath("/dashboard/production");
  return { success: true, bom: data };
}

export async function deleteBomAction(bomId: string): Promise<BomActionResult> {
  const manager = await getBomManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("bill_of_materials")
    .delete()
    .eq("id", bomId)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return { success: false, message: "Bill of Materials not found." };
  }

  revalidatePath("/dashboard/bom");
  revalidatePath("/dashboard/production");
  return { success: true };
}
