import { redirect } from "next/navigation";
import {
  DashboardOverview,
  DashboardOverviewError,
} from "@/components/dashboard/dashboard-overview";
import { dashboardOverviewMetricsSchema } from "@/lib/validations/dashboard-overview";
import { createClient } from "@/lib/supabase/server";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) {
    console.error("[Overview] Could not verify the current user.", {
      code: userError.code,
    });
    return <DashboardOverviewError />;
  }
  if (!user) {
    redirect("/login");
  }

  const { data: membership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    console.error("[Overview] Business membership lookup failed.", {
      code: membershipError.code,
    });
    return <DashboardOverviewError />;
  }
  if (!membership) {
    redirect("/onboarding");
  }

  const businessId = membership.business_id;
  const [metricsResult, ordersResult, customersResult, movementsResult] =
    await Promise.all([
      supabase.rpc("get_business_dashboard_overview", {
        p_business_id: businessId,
      }),
      supabase
        .from("orders")
        .select(
          "id, order_number, customer_name, order_date, created_at, status, payment_status, total_amount",
        )
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("customers")
        .select("id, name, email, created_at, total_orders")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("inventory_movements")
        .select(
          "id, product_name, movement_type, change_quantity, created_at, reason",
        )
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

  const parsedMetrics = dashboardOverviewMetricsSchema.safeParse(
    metricsResult.data,
  );
  if (
    metricsResult.error ||
    !parsedMetrics.success ||
    ordersResult.error ||
    customersResult.error ||
    movementsResult.error
  ) {
    console.error("[Overview] Business data lookup failed.", {
      metricsCode: metricsResult.error?.code,
      ordersCode: ordersResult.error?.code,
      customersCode: customersResult.error?.code,
      movementsCode: movementsResult.error?.code,
      invalidMetrics: !parsedMetrics.success,
    });
    return <DashboardOverviewError />;
  }

  const orders = ordersResult.data;
  const orderIds = orders.map((order) => order.id);
  const itemsResult =
    orderIds.length > 0
      ? await supabase
          .from("order_items")
          .select("order_id, product_name, quantity")
          .eq("business_id", businessId)
          .in("order_id", orderIds)
      : { data: [], error: null };

  if (itemsResult.error) {
    console.error("[Overview] Recent order items could not be loaded.", {
      code: itemsResult.error.code,
    });
    return <DashboardOverviewError />;
  }

  return (
    <DashboardOverview
      customers={customersResult.data}
      metrics={parsedMetrics.data}
      movements={movementsResult.data}
      orderItems={itemsResult.data}
      orders={orders}
    />
  );
}
