import { redirect } from "next/navigation";
import { QualityControlManagement } from "@/components/manufacturing/quality-control-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type { QualityInspectionRecord, QcDecision } from "@/lib/validations/manufacturing";

export default async function QualityControlPage() {
  const context = await getActiveBusinessContext("quality-control");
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

  const [ordersResult, inspectionsResult, teamResult] = await Promise.all([
    context.supabase
      .from("production_orders")
      .select("*")
      .eq("business_id", context.businessId)
      .eq("status", "completed")
      .order("completed_at", { ascending: false }),
    context.supabase
      .from("quality_inspections")
      .select("*")
      .eq("business_id", context.businessId)
      .order("inspected_at", { ascending: false }),
    context.supabase.rpc("get_business_team_members", {
      p_business_id: context.businessId,
    }),
  ]);

  const loadError =
    ordersResult.error?.message ??
    inspectionsResult.error?.message ??
    teamResult.error?.message ??
    null;

  const orders = ordersResult.data ?? [];
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const memberNameById = new Map(
    (teamResult.data ?? []).map((member) => [
      member.user_id,
      member.full_name?.trim() || member.email?.split("@")[0] || "Inspector",
    ]),
  );

  const pendingOrders = orders.filter(
    (order) =>
      order.qc_status === "pending_inspection" ||
      order.qc_status === "rework_required",
  );

  const inspections: QualityInspectionRecord[] = (inspectionsResult.data ?? []).map(
    (row) => {
      const order = orderById.get(row.production_order_id);
      return {
        id: row.id,
        businessId: row.business_id,
        productionOrderId: row.production_order_id,
        orderNumber: order?.order_number ?? "Production Order",
        productId: order?.product_id ?? "",
        productName: order?.product_name ?? "Product",
        productSku: order?.product_sku ?? "—",
        inspectedQuantity: row.inspected_quantity,
        acceptedQuantity: row.accepted_quantity,
        rejectedQuantity: row.rejected_quantity,
        decision: row.decision as QcDecision,
        defectNotes: row.defect_notes,
        stockReleased: row.stock_released,
        inspectedBy: row.inspected_by,
        inspectorName: row.inspected_by
          ? memberNameById.get(row.inspected_by) ?? "Team member"
          : null,
        inspectedAt: row.inspected_at,
        createdAt: row.created_at,
      };
    },
  );

  return (
    <QualityControlManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      inspections={inspections}
      loadError={loadError}
      pendingOrders={pendingOrders}
    />
  );
}
