"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  createPurchaseOrderSchema,
  purchaseOrderStatusSchema,
  supplierSchema,
  type PurchaseOrderStatus,
} from "@/lib/validations/manufacturing";

export type ProcurementActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid record.");

async function getProcurementManager() {
  const context = await getActiveBusinessContext("procurement");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage procurement.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage procurement.",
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
      error: "Suppliers & Procurement is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage suppliers and purchase orders.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateProcurementPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/procurement");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/production");
}

export async function saveSupplierAction(
  formData: FormData,
): Promise<ProcurementActionResult> {
  const supplierIdRaw = String(formData.get("supplierId") ?? "").trim();
  if (supplierIdRaw) {
    const idCheck = uuidSchema.safeParse(supplierIdRaw);
    if (!idCheck.success) {
      return { success: false, message: "Choose a valid supplier." };
    }
  }

  const parsed = supplierSchema.safeParse({
    name: formData.get("name"),
    contactName: formData.get("contactName") ?? "",
    email: formData.get("email") ?? "",
    phone: formData.get("phone") ?? "",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid supplier details.",
    };
  }

  const manager = await getProcurementManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  if (supplierIdRaw) {
    const { error } = await manager.supabase
      .from("suppliers")
      .update({
        name: parsed.data.name,
        contact_name: parsed.data.contactName,
        email: parsed.data.email,
        phone: parsed.data.phone,
        notes: parsed.data.notes,
      })
      .eq("id", supplierIdRaw)
      .eq("business_id", manager.businessId);

    if (error) {
      return {
        success: false,
        message: error.message ?? "Could not update supplier.",
      };
    }

    revalidateProcurementPaths();
    return { success: true, message: "Supplier updated." };
  }

  const { error } = await manager.supabase.from("suppliers").insert({
    business_id: manager.businessId,
    name: parsed.data.name,
    contact_name: parsed.data.contactName,
    email: parsed.data.email,
    phone: parsed.data.phone,
    notes: parsed.data.notes,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not create supplier.",
    };
  }

  revalidateProcurementPaths();
  return { success: true, message: "Supplier added." };
}

export async function deleteSupplierAction(
  supplierId: string,
): Promise<ProcurementActionResult> {
  const idCheck = uuidSchema.safeParse(supplierId);
  if (!idCheck.success) {
    return { success: false, message: "Choose a valid supplier." };
  }

  const manager = await getProcurementManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase
    .from("suppliers")
    .delete()
    .eq("id", idCheck.data)
    .eq("business_id", manager.businessId);

  if (error) {
    return {
      success: false,
      message:
        error.code === "23503"
          ? "This supplier has existing purchase orders and cannot be deleted."
          : error.message ?? "Could not delete supplier.",
    };
  }

  revalidateProcurementPaths();
  return { success: true, message: "Supplier removed." };
}

export async function createPurchaseOrderAction(
  formData: FormData,
): Promise<ProcurementActionResult> {
  let rawItems: unknown = [];
  try {
    rawItems = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { success: false, message: "Invalid purchase order line items." };
  }

  const parsed = createPurchaseOrderSchema.safeParse({
    supplierId: formData.get("supplierId"),
    expectedDelivery: formData.get("expectedDelivery") ?? "",
    notes: formData.get("notes") ?? "",
    items: rawItems,
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid purchase order details.",
    };
  }

  const manager = await getProcurementManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const rpcItems = parsed.data.items.map((item) => ({
    material_id: item.productId,
    quantity: item.quantity,
    unit_cost: item.unitCost,
  }));

  const { error } = await manager.supabase.rpc("create_purchase_order", {
    p_business_id: manager.businessId,
    p_supplier_id: parsed.data.supplierId,
    p_expected_delivery: parsed.data.expectedDelivery,
    p_notes: parsed.data.notes,
    p_items: rpcItems,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not create purchase order.",
    };
  }

  revalidateProcurementPaths();
  return { success: true, message: "Purchase order created." };
}

export async function transitionPurchaseOrderAction(
  poId: string,
  nextStatus: PurchaseOrderStatus,
): Promise<ProcurementActionResult> {
  const idCheck = uuidSchema.safeParse(poId);
  const statusCheck = purchaseOrderStatusSchema.safeParse(nextStatus);
  if (!idCheck.success || !statusCheck.success) {
    return { success: false, message: "Invalid purchase order update." };
  }

  const manager = await getProcurementManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.rpc("transition_purchase_order", {
    p_business_id: manager.businessId,
    p_po_id: idCheck.data,
    p_next_status: statusCheck.data,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update purchase order status.",
    };
  }

  revalidateProcurementPaths();
  return {
    success: true,
    message:
      statusCheck.data === "received"
        ? "Purchase order marked received and inventory updated."
        : "Purchase order status updated.",
  };
}
