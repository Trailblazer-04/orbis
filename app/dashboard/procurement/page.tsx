import { redirect } from "next/navigation";
import { ProcurementManagement } from "@/components/manufacturing/procurement-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  PurchaseOrderItemRecord,
  PurchaseOrderRecord,
  SupplierRecord,
} from "@/lib/validations/manufacturing";

export default async function ProcurementPage() {
  const context = await getActiveBusinessContext("procurement");
  if (context.status === "unauthenticated") {
    redirect("/login");
  }
  if (context.status === "no-business") {
    redirect("/onboarding");
  }
  if (context.status === "module-disabled") {
    redirect("/dashboard");
  }
  if (context.status === "error") {
    throw context.error;
  }

  const [suppliersResult, ordersResult, itemsResult, productsResult] =
    await Promise.all([
      context.supabase
        .from("suppliers")
        .select("*")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase
        .from("purchase_orders")
        .select("*")
        .eq("business_id", context.businessId)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("purchase_order_items")
        .select("*")
        .eq("business_id", context.businessId),
      context.supabase
        .from("products")
        .select("id, name, sku, available_stock, cost_price")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
    ]);

  const loadError =
    suppliersResult.error?.message ??
    ordersResult.error?.message ??
    itemsResult.error?.message ??
    productsResult.error?.message ??
    null;

  const suppliers: SupplierRecord[] = (suppliersResult.data ?? []).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    name: row.name,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  const itemsByPo = new Map<string, PurchaseOrderItemRecord[]>();
  for (const row of itemsResult.data ?? []) {
    const list = itemsByPo.get(row.purchase_order_id) ?? [];
    list.push({
      id: row.id,
      purchaseOrderId: row.purchase_order_id,
      productId: row.material_id,
      productName: row.material_name,
      productSku: row.material_sku,
      quantity: row.quantity,
      unitCost: Number(row.unit_cost),
      lineTotal: Number(row.line_total),
    });
    itemsByPo.set(row.purchase_order_id, list);
  }

  const purchaseOrders: PurchaseOrderRecord[] = (ordersResult.data ?? []).map(
    (row) => ({
      id: row.id,
      businessId: row.business_id,
      poNumber: row.po_number,
      supplierId: row.supplier_id,
      supplierName: row.supplier_name,
      status: row.status,
      expectedDelivery: row.expected_delivery,
      totalAmount: Number(row.total_cost),
      notes: row.notes,
      orderedAt: row.ordered_at,
      receivedAt: row.received_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      items: itemsByPo.get(row.id) ?? [],
    }),
  );

  return (
    <ProcurementManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      isRestaurantBusiness={context.industryKey === "restaurant"}
      loadError={loadError}
      materials={productsResult.data ?? []}
      purchaseOrders={purchaseOrders}
      suppliers={suppliers}
    />
  );
}
