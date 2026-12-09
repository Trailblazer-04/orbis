import { redirect } from "next/navigation";
import { OrderManagement } from "@/components/orders/order-management";
import { createClient } from "@/lib/supabase/server";

export default async function OrdersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    throw membershipError;
  }
  if (!membership) {
    redirect("/onboarding");
  }

  const [ordersResult, customersResult, productsResult] = await Promise.all([
    supabase
      .from("orders")
      .select("*")
      .eq("business_id", membership.business_id)
      .order("order_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, name, email, phone")
      .eq("business_id", membership.business_id)
      .order("name", { ascending: true }),
    supabase
      .from("products")
      .select("id, name, sku, selling_price, available_stock, is_active")
      .eq("business_id", membership.business_id)
      .order("name", { ascending: true }),
  ]);

  const orderIds = (ordersResult.data ?? []).map((order) => order.id);
  const itemsResult =
    orderIds.length > 0
      ? await supabase
          .from("order_items")
          .select("*")
          .eq("business_id", membership.business_id)
          .in("order_id", orderIds)
          .order("product_name", { ascending: true })
      : { data: [], error: null };

  const loadError =
    ordersResult.error?.message ??
    customersResult.error?.message ??
    productsResult.error?.message ??
    itemsResult.error?.message ??
    null;

  return (
    <OrderManagement
      canManage={membership.role === "owner" || membership.role === "admin"}
      customers={customersResult.data ?? []}
      items={itemsResult.data ?? []}
      loadError={loadError}
      orders={ordersResult.data ?? []}
      products={productsResult.data ?? []}
    />
  );
}
