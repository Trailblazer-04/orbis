import { redirect } from "next/navigation";
import { BomManagement } from "@/components/manufacturing/bom-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function BomPage() {
  const context = await getActiveBusinessContext("bom");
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

  const [bomsResult, itemsResult, productsResult] = await Promise.all([
    context.supabase
      .from("bill_of_materials")
      .select("*")
      .eq("business_id", context.businessId)
      .order("updated_at", { ascending: false }),
    context.supabase
      .from("bom_items")
      .select("*")
      .eq("business_id", context.businessId),
    context.supabase
      .from("products")
      .select("id, name, sku, item_type, available_stock, low_stock_threshold, cost_price, selling_price")
      .eq("business_id", context.businessId)
      .order("name", { ascending: true }),
  ]);

  const loadError =
    bomsResult.error?.message ??
    itemsResult.error?.message ??
    productsResult.error?.message ??
    null;

  return (
    <BomManagement
      bomItems={itemsResult.data ?? []}
      boms={bomsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      isRestaurantBusiness={context.industryKey === "restaurant"}
      loadError={loadError}
      products={productsResult.data ?? []}
    />
  );
}
