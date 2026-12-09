import { redirect } from "next/navigation";
import { ProductionManagement } from "@/components/manufacturing/production-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function ProductionPage() {
  const context = await getActiveBusinessContext("production");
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

  const [ordersResult, materialsResult, bomsResult, productsResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("production_orders")
        .select("*")
        .eq("business_id", context.businessId)
        .order("deadline", { ascending: true })
        .order("created_at", { ascending: false }),
      context.supabase
        .from("production_order_materials")
        .select("*")
        .eq("business_id", context.businessId),
      context.supabase
        .from("bill_of_materials")
        .select("id, product_id")
        .eq("business_id", context.businessId),
      context.supabase
        .from("products")
        .select("id, name, sku, available_stock")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const bomProductIds = new Set(
    (bomsResult.data ?? []).map((b) => b.product_id),
  );
  const buildableProducts = (productsResult.data ?? []).filter((p) =>
    bomProductIds.has(p.id),
  );

  const loadError =
    ordersResult.error?.message ??
    materialsResult.error?.message ??
    bomsResult.error?.message ??
    productsResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <ProductionManagement
      buildableProducts={buildableProducts}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      loadError={loadError}
      orderMaterials={materialsResult.data ?? []}
      orders={ordersResult.data ?? []}
      products={productsResult.data ?? []}
      staff={(teamResult.data ?? []).map((member) => ({
        userId: member.user_id,
        name:
          member.full_name?.trim() ||
          member.email?.split("@")[0] ||
          "Operator",
      }))}
    />
  );
}
