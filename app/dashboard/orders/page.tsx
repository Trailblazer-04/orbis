import { redirect } from "next/navigation";
import { OrderManagement } from "@/components/orders/order-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type { RestaurantServiceType } from "@/lib/validations/restaurant";

export default async function OrdersPage() {
  const context = await getActiveBusinessContext("orders");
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

  const isRestaurantServiceEnabled =
    context.enabledModuleKeys.includes("restaurant-services");

  const [ordersResult, customersResult, productsResult, serviceConfigsResult] =
    await Promise.all([
      context.supabase
        .from("orders")
        .select("*")
        .eq("business_id", context.businessId)
        .order("order_date", { ascending: false })
        .order("created_at", { ascending: false }),
      context.supabase
        .from("customers")
        .select("id, name, email, phone")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase
        .from("products")
        .select("id, name, sku, selling_price, available_stock, is_active")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      isRestaurantServiceEnabled
        ? context.supabase
            .from("restaurant_service_configs")
            .select("service_type, is_enabled")
            .eq("business_id", context.businessId)
        : Promise.resolve({ data: null, error: null }),
    ]);

  const orderIds = (ordersResult.data ?? []).map((order) => order.id);
  const itemsResult =
    orderIds.length > 0
      ? await context.supabase
          .from("order_items")
          .select("*")
          .eq("business_id", context.businessId)
          .in("order_id", orderIds)
          .order("product_name", { ascending: true })
      : { data: [], error: null };

  const loadError =
    ordersResult.error?.message ??
    customersResult.error?.message ??
    productsResult.error?.message ??
    itemsResult.error?.message ??
    null;

  const enabledServiceTypes: RestaurantServiceType[] | undefined =
    isRestaurantServiceEnabled
      ? (() => {
          const enabled = (serviceConfigsResult.data ?? [])
            .filter((row) => row.is_enabled)
            .map((row) => row.service_type);
          return enabled.length > 0
            ? enabled
            : ["dine_in", "takeaway", "delivery"];
        })()
      : undefined;

  return (
    <OrderManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={customersResult.data ?? []}
      enabledServiceTypes={enabledServiceTypes}
      items={itemsResult.data ?? []}
      loadError={loadError}
      orders={ordersResult.data ?? []}
      products={productsResult.data ?? []}
    />
  );
}
