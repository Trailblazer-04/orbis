import { redirect } from "next/navigation";
import { ProductManagement } from "@/components/products/product-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function ProductsPage() {
  const context = await getActiveBusinessContext("products");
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

  const { data, error } = await context.supabase
    .from("products")
    .select("*")
    .eq("business_id", context.businessId)
    .order("created_at", { ascending: false });

  const isManufacturingBusiness = new Set(context.enabledModuleKeys).has("bom");
  const isRestaurantBusiness = context.industryKey === "restaurant";

  return (
    <ProductManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      isManufacturingBusiness={isManufacturingBusiness}
      isRestaurantBusiness={isRestaurantBusiness}
      loadError={error?.message ?? null}
      products={data ?? []}
    />
  );
}
