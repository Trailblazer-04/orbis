import { redirect } from "next/navigation";
import { ProductionCostingManagement } from "@/components/manufacturing/production-costing-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  MachineRecord,
  ProductionCostEntryRecord,
  ProductionOrder,
  ProductionOrderMaterial,
  ProductionWorkerRecord,
} from "@/lib/validations/manufacturing";

export default async function ProductionCostingPage() {
  const context = await getActiveBusinessContext("production-costing");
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

  const [
    ordersResult,
    materialsResult,
    costsResult,
    productsResult,
    poResult,
    poItemsResult,
    workersResult,
    machinesResult,
  ] = await Promise.all([
    context.supabase
      .from("production_orders")
      .select("*")
      .eq("business_id", context.businessId)
      .order("created_at", { ascending: false }),
    context.supabase
      .from("production_order_materials")
      .select("*")
      .eq("business_id", context.businessId),
    context.supabase
      .from("production_cost_entries")
      .select("*")
      .eq("business_id", context.businessId)
      .order("incurred_at", { ascending: false }),
    context.supabase
      .from("products")
      .select("id, name, sku, cost_price, selling_price")
      .eq("business_id", context.businessId),
    context.supabase
      .from("purchase_orders")
      .select("id, status, received_at")
      .eq("business_id", context.businessId)
      .eq("status", "received")
      .order("received_at", { ascending: false }),
    context.supabase
      .from("purchase_order_items")
      .select("purchase_order_id, material_id, unit_cost")
      .eq("business_id", context.businessId),
    context.supabase
      .from("production_workers")
      .select("*")
      .eq("business_id", context.businessId)
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    context.supabase
      .from("machines")
      .select("*")
      .eq("business_id", context.businessId)
      .order("name", { ascending: true }),
  ]);

  const loadError =
    ordersResult.error?.message ??
    materialsResult.error?.message ??
    costsResult.error?.message ??
    productsResult.error?.message ??
    workersResult.error?.message ??
    machinesResult.error?.message ??
    null;

  const receivedPoOrder = new Map<string, number>();
  (poResult.data ?? []).forEach((po, index) => {
    receivedPoOrder.set(po.id, index);
  });

  const latestProcurementCostByMaterial: Record<string, number> = {};
  const bestRankByMaterial = new Map<string, number>();
  for (const item of poItemsResult.data ?? []) {
    const rank = receivedPoOrder.get(item.purchase_order_id);
    if (rank === undefined) {
      continue;
    }
    const currentBest = bestRankByMaterial.get(item.material_id);
    if (currentBest === undefined || rank < currentBest) {
      bestRankByMaterial.set(item.material_id, rank);
      latestProcurementCostByMaterial[item.material_id] = Number(item.unit_cost);
    }
  }

  const costEntries: ProductionCostEntryRecord[] = (costsResult.data ?? []).map(
    (row) => ({
      id: row.id,
      businessId: row.business_id,
      productionOrderId: row.production_order_id,
      costType: row.cost_type,
      description: row.description,
      hours: Number(row.hours),
      rate: Number(row.rate),
      amount: Number(row.amount),
      workerId: row.worker_id,
      machineId: row.machine_id,
      incurredAt: row.incurred_at,
      createdAt: row.created_at,
    }),
  );

  const workers: ProductionWorkerRecord[] = (workersResult.data ?? []).map(
    (row) => ({
      id: row.id,
      businessId: row.business_id,
      userId: row.user_id,
      fullName: row.full_name,
      roleTitle: row.role_title,
      shift: row.shift,
      hourlyRate: Number(row.hourly_rate),
      isActive: row.is_active,
      responsibilities: row.responsibilities,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }),
  );

  const machines: MachineRecord[] = (machinesResult.data ?? []).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    name: row.name,
    code: row.code,
    workCenter: row.work_center,
    status: row.status,
    hourlyOperatingCost: Number(row.hourly_operating_cost),
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return (
    <ProductionCostingManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      costEntries={costEntries}
      latestProcurementCostByMaterial={latestProcurementCostByMaterial}
      loadError={loadError}
      machines={machines}
      orderMaterials={(materialsResult.data ?? []) as ProductionOrderMaterial[]}
      orders={(ordersResult.data ?? []) as ProductionOrder[]}
      products={(productsResult.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        costPrice: Number(p.cost_price),
        sellingPrice: Number(p.selling_price),
      }))}
      workers={workers}
    />
  );
}
