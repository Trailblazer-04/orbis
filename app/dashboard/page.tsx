import { redirect } from "next/navigation";
import { AgencyOverview } from "@/components/dashboard/agency-overview";
import { ConsultingOverview } from "@/components/dashboard/consulting-overview";
import {
  DashboardOverview,
  DashboardOverviewError,
} from "@/components/dashboard/dashboard-overview";
import { ManufacturingOverview } from "@/components/dashboard/manufacturing-overview";
import { ServiceOverview } from "@/components/dashboard/service-overview";
import {
  WorkspaceChooser,
  type WorkspaceChoice,
} from "@/components/dashboard/workspace-chooser";
import { agencyOverviewMetricsSchema } from "@/lib/validations/agency";
import { consultingOverviewMetricsSchema } from "@/lib/validations/consulting";
import { manufacturingOverviewMetricsSchema } from "@/lib/validations/manufacturing";
import { serviceOverviewMetricsSchema } from "@/lib/validations/appointment";
import { dashboardOverviewMetricsSchema } from "@/lib/validations/dashboard-overview";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { fetchInventoryStockAlerts } from "@/lib/inventory-alerts";

export default async function DashboardPage() {
  const context = await getActiveBusinessContext("overview");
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
    console.error("[Overview] Business membership lookup failed.", {
      code: context.error.code,
    });
    return <DashboardOverviewError />;
  }

  const { supabase, businessId } = context;

  if (context.memberships.length > 1 && !context.hasExplicitSelection) {
    const businessIds = context.memberships.map((m) => m.business_id);
    const { data: businesses } = await supabase
      .from("businesses")
      .select("id, name, industry_key")
      .in("id", businessIds);

    const byId = new Map((businesses ?? []).map((b) => [b.id, b]));
    const choices: WorkspaceChoice[] = context.memberships.flatMap((m) => {
      const b = byId.get(m.business_id);
      return b
        ? [
            {
              id: b.id,
              name: b.name,
              industryKey: b.industry_key,
              role: m.role,
            },
          ]
        : [];
    });

    if (choices.length > 1) {
      return <WorkspaceChooser workspaces={choices} />;
    }
  }

  const enabledModules = new Set(context.enabledModuleKeys);
  const isManufacturingOverview =
    enabledModules.has("production") && !enabledModules.has("orders");

  if (isManufacturingOverview) {
    const [mfgResult, inventoryAlerts] = await Promise.all([
      supabase.rpc("get_manufacturing_dashboard_overview", {
        p_business_id: businessId,
      }),
      enabledModules.has("inventory")
        ? fetchInventoryStockAlerts(supabase, businessId)
        : Promise.resolve(null),
    ]);

    const parsedMfg = manufacturingOverviewMetricsSchema.safeParse(
      mfgResult.data,
    );
    if (mfgResult.error || !parsedMfg.success) {
      console.error("[Overview] Manufacturing overview lookup failed.", {
        mfgCode: mfgResult.error?.code,
        invalidMetrics: !parsedMfg.success,
      });
      return <DashboardOverviewError />;
    }

    return (
      <ManufacturingOverview
        asOfDate={new Date().toISOString().slice(0, 10)}
        enabledModuleKeys={context.enabledModuleKeys}
        inventoryAlerts={inventoryAlerts}
        metrics={parsedMfg.data}
      />
    );
  }

  const isAgencyOverview =
    enabledModules.has("campaigns") && !enabledModules.has("orders");

  if (isAgencyOverview) {
    const agencyResult = await supabase.rpc("get_agency_dashboard_overview", {
      p_business_id: businessId,
    });

    const parsedAgency = agencyOverviewMetricsSchema.safeParse(
      agencyResult.data,
    );
    if (agencyResult.error || !parsedAgency.success) {
      console.error("[Overview] Agency overview lookup failed.", {
        agencyCode: agencyResult.error?.code,
        invalidMetrics: !parsedAgency.success,
      });
      return <DashboardOverviewError />;
    }

    return (
      <AgencyOverview
        asOfDate={new Date().toISOString().slice(0, 10)}
        enabledModuleKeys={context.enabledModuleKeys}
        metrics={parsedAgency.data}
      />
    );
  }

  const isConsultingOverview =
    enabledModules.has("engagements") && !enabledModules.has("orders");

  if (isConsultingOverview) {
    const [consultingResult, clientCountResult] = await Promise.all([
      supabase.rpc("get_consulting_dashboard_overview", {
        p_business_id: businessId,
      }),
      enabledModules.has("customers")
        ? supabase
            .from("customers")
            .select("id", { count: "exact", head: true })
            .eq("business_id", businessId)
        : Promise.resolve({ count: 0, error: null }),
    ]);

    const parsedConsulting = consultingOverviewMetricsSchema.safeParse(
      consultingResult.data,
    );
    if (
      consultingResult.error ||
      !parsedConsulting.success ||
      clientCountResult.error
    ) {
      console.error("[Overview] Consulting overview lookup failed.", {
        consultingCode: consultingResult.error?.code,
        clientCode: clientCountResult.error?.code,
        invalidMetrics: !parsedConsulting.success,
      });
      return <DashboardOverviewError />;
    }

    return (
      <ConsultingOverview
        asOfDate={new Date().toISOString().slice(0, 10)}
        enabledModuleKeys={context.enabledModuleKeys}
        metrics={parsedConsulting.data}
        totalClients={clientCountResult.count ?? 0}
      />
    );
  }

  const isServiceOverview =
    (enabledModules.has("services") || enabledModules.has("appointments")) &&
    !enabledModules.has("orders");

  if (isServiceOverview) {
    const [serviceResult, customerCountResult, inventoryAlerts] =
      await Promise.all([
        supabase.rpc("get_service_dashboard_overview", {
          p_business_id: businessId,
        }),
        enabledModules.has("customers")
          ? supabase
              .from("customers")
              .select("id", { count: "exact", head: true })
              .eq("business_id", businessId)
          : Promise.resolve({ count: 0, error: null }),
        enabledModules.has("inventory")
          ? fetchInventoryStockAlerts(supabase, businessId)
          : Promise.resolve(null),
      ]);

    const parsedServiceMetrics = serviceOverviewMetricsSchema.safeParse(
      serviceResult.data,
    );
    if (
      serviceResult.error ||
      !parsedServiceMetrics.success ||
      customerCountResult.error
    ) {
      console.error("[Overview] Service overview lookup failed.", {
        serviceCode: serviceResult.error?.code,
        customerCode: customerCountResult.error?.code,
        invalidMetrics: !parsedServiceMetrics.success,
      });
      return <DashboardOverviewError />;
    }

    return (
      <ServiceOverview
        asOfDate={new Date().toISOString().slice(0, 10)}
        enabledModuleKeys={context.enabledModuleKeys}
        inventoryAlerts={inventoryAlerts}
        metrics={parsedServiceMetrics.data}
        totalCustomers={customerCountResult.count ?? 0}
      />
    );
  }

  const [
    metricsResult,
    ordersResult,
    customersResult,
    movementsResult,
    inventoryAlerts,
  ] = await Promise.all([
    supabase.rpc("get_business_dashboard_overview", {
      p_business_id: businessId,
    }),
    enabledModules.has("orders")
      ? supabase
          .from("orders")
          .select(
            "id, order_number, customer_name, order_date, created_at, status, payment_status, total_amount",
          )
          .eq("business_id", businessId)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    enabledModules.has("customers")
      ? supabase
          .from("customers")
          .select("id, name, email, created_at, total_orders")
          .eq("business_id", businessId)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    enabledModules.has("inventory")
      ? supabase
          .from("inventory_movements")
          .select(
            "id, product_name, movement_type, change_quantity, created_at, reason",
          )
          .eq("business_id", businessId)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    enabledModules.has("inventory")
      ? fetchInventoryStockAlerts(supabase, businessId)
      : Promise.resolve(null),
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

  const sourceMetrics = parsedMetrics.data;
  const metrics = {
    ...sourceMetrics,
    totalCustomers: enabledModules.has("customers")
      ? sourceMetrics.totalCustomers
      : 0,
    totalProducts: enabledModules.has("products")
      ? sourceMetrics.totalProducts
      : 0,
    totalOrders: enabledModules.has("orders") ? sourceMetrics.totalOrders : 0,
    totalRevenue: enabledModules.has("orders") ? sourceMetrics.totalRevenue : 0,
    currentMonthRevenue: enabledModules.has("orders")
      ? sourceMetrics.currentMonthRevenue
      : 0,
    currentMonthCollectedRevenue: enabledModules.has("orders")
      ? sourceMetrics.currentMonthCollectedRevenue
      : 0,
    currentMonthOrders: enabledModules.has("orders")
      ? sourceMetrics.currentMonthOrders
      : 0,
    salesTrend: enabledModules.has("orders")
      ? sourceMetrics.salesTrend
      : sourceMetrics.salesTrend.map((point) => ({
          ...point,
          revenue: 0,
          orderCount: 0,
        })),
    totalStockUnits: enabledModules.has("inventory")
      ? (inventoryAlerts?.totalStockUnits ?? sourceMetrics.totalStockUnits)
      : 0,
    inventoryValueAtCost: enabledModules.has("inventory")
      ? (inventoryAlerts?.inventoryValueAtCost ??
        sourceMetrics.inventoryValueAtCost)
      : 0,
    lowStockCount: enabledModules.has("inventory")
      ? (inventoryAlerts?.lowStockCount ?? sourceMetrics.lowStockCount)
      : 0,
    outOfStockCount: enabledModules.has("inventory")
      ? (inventoryAlerts?.outOfStockCount ?? sourceMetrics.outOfStockCount)
      : 0,
    lowStockProducts: enabledModules.has("inventory")
      ? (inventoryAlerts?.alertProducts ?? sourceMetrics.lowStockProducts)
      : [],
  };

  return (
    <DashboardOverview
      customers={customersResult.data ?? []}
      enabledModuleKeys={context.enabledModuleKeys}
      isRestaurantBusiness={context.industryKey === "restaurant"}
      metrics={metrics}
      movements={movementsResult.data ?? []}
      orderItems={itemsResult.data}
      orders={orders}
    />
  );
}
