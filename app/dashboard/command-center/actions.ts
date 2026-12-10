"use server";

import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { getAssistantAnswer } from "@/lib/assistant/provider";

const assistantRequestSchema = z.object({
  question: z.string().trim().min(2).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1200),
      }),
    )
    .max(10),
});

export type AssistantActionResult =
  | { success: true; answer: string; provider: "gemini" | "groq" }
  | { success: false; message: string };

function filterAssistantContext(
  context: unknown,
  enabledModuleKeys: ReadonlySet<string>,
) {
  const parsed = z.record(z.string(), z.unknown()).safeParse(context);
  if (!parsed.success) {
    return null;
  }

  const filtered = { ...parsed.data };
  if (!enabledModuleKeys.has("orders")) {
    delete filtered.currentMonth;
    delete filtered.sixMonthSalesTrend;
    delete filtered.orderStatuses;
    delete filtered.recentOrders;
  }
  if (
    !enabledModuleKeys.has("customers") ||
    !enabledModuleKeys.has("orders")
  ) {
    delete filtered.topCustomersByCollectedRevenue;
  }
  if (!enabledModuleKeys.has("products") || !enabledModuleKeys.has("orders")) {
    delete filtered.topProductsByUnitsSold;
  }
  if (!enabledModuleKeys.has("inventory")) {
    delete filtered.inventorySummary;
    delete filtered.lowStockProducts;
  }

  filtered.enabledModules = [...enabledModuleKeys];
  return filtered;
}

export async function askBusinessAssistant(
  input: unknown,
): Promise<AssistantActionResult> {
  const parsed = assistantRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Your message could not be read. Please shorten it and try again.",
    };
  }

  const context = await getActiveBusinessContext("command-center");
  if (context.status === "unauthenticated") {
    return {
      success: false,
      message: "Your session has expired. Sign in again to continue.",
    };
  }
  if (context.status === "module-disabled") {
    return {
      success: false,
      message: "The AI Command Center is not enabled for this workspace.",
    };
  }
  if (context.status !== "ready") {
    return {
      success: false,
      message: "We couldn't find your business workspace. Refresh and try again.",
    };
  }

  const enabledModuleSet = new Set(context.enabledModuleKeys);
  const hasServiceModules =
    enabledModuleSet.has("services") || enabledModuleSet.has("appointments");
  const hasConsultingModules =
    enabledModuleSet.has("engagements") || enabledModuleSet.has("tasks");
  const hasAgencyModules =
    enabledModuleSet.has("campaigns") || enabledModuleSet.has("campaign-tasks");
  const hasManufacturingModules =
    (enabledModuleSet.has("bom") || enabledModuleSet.has("production")) &&
    !enabledModuleSet.has("orders");
  const hasRestaurantModules =
    enabledModuleSet.has("kitchen") ||
    enabledModuleSet.has("tables") ||
    enabledModuleSet.has("restaurant-services");
  const hasEcommerceModules =
    enabledModuleSet.has("fulfillment") ||
    enabledModuleSet.has("returns") ||
    enabledModuleSet.has("ecommerce-analytics") ||
    enabledModuleSet.has("payments") ||
    enabledModuleSet.has("storefront");

  const [
    assistantResult,
    serviceResult,
    consultingResult,
    agencyResult,
    mfgResult,
    kitchenResult,
    tablesResult,
    reservationsResult,
    restaurantServiceConfigsResult,
    shipmentsResult,
    returnsResult,
    paymentsResult,
  ] = await Promise.all([
    context.supabase.rpc("get_business_assistant_context", {
      p_business_id: context.businessId,
    }),
    hasServiceModules
      ? context.supabase.rpc("get_service_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasConsultingModules
      ? context.supabase.rpc("get_consulting_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasAgencyModules
      ? context.supabase.rpc("get_agency_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasManufacturingModules
      ? context.supabase.rpc("get_manufacturing_assistant_context", {
          p_business_id: context.businessId,
        })
      : Promise.resolve({ data: null, error: null }),
    hasRestaurantModules && enabledModuleSet.has("kitchen")
      ? context.supabase
          .from("kitchen_tickets")
          .select("status, priority, station, table_or_channel, target_prep_minutes, queued_at")
          .eq("business_id", context.businessId)
          .limit(200)
      : Promise.resolve({ data: null, error: null }),
    hasRestaurantModules && enabledModuleSet.has("tables")
      ? context.supabase
          .from("dining_tables")
          .select("table_number, section, capacity, status, current_order_id")
          .eq("business_id", context.businessId)
      : Promise.resolve({ data: null, error: null }),
    hasRestaurantModules && enabledModuleSet.has("tables")
      ? context.supabase
          .from("table_reservations")
          .select("guest_name, party_size, reservation_date, start_time, status, is_walk_in")
          .eq("business_id", context.businessId)
          .gte("reservation_date", new Date().toISOString().slice(0, 10))
          .order("reservation_date", { ascending: true })
          .order("start_time", { ascending: true })
          .limit(50)
      : Promise.resolve({ data: null, error: null }),
    hasRestaurantModules && enabledModuleSet.has("restaurant-services")
      ? context.supabase
          .from("restaurant_service_configs")
          .select("service_type, is_enabled, default_prep_minutes, service_fee")
          .eq("business_id", context.businessId)
      : Promise.resolve({ data: null, error: null }),
    hasEcommerceModules && enabledModuleSet.has("fulfillment")
      ? context.supabase
          .from("order_shipments")
          .select("carrier, shipping_cost, status")
          .eq("business_id", context.businessId)
          .limit(200)
      : Promise.resolve({ data: null, error: null }),
    hasEcommerceModules && enabledModuleSet.has("returns")
      ? context.supabase
          .from("order_returns")
          .select("return_number, reason, status, refund_amount, stock_restocked")
          .eq("business_id", context.businessId)
          .limit(200)
      : Promise.resolve({ data: null, error: null }),
    hasEcommerceModules && enabledModuleSet.has("payments")
      ? context.supabase
          .from("payment_transactions")
          .select("status, amount, refunded_amount, provider")
          .eq("business_id", context.businessId)
          .limit(200)
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (assistantResult.error || !assistantResult.data) {
    return {
      success: false,
      message: "We couldn't retrieve your business data. Please try again.",
    };
  }

  const businessContext = filterAssistantContext(
    assistantResult.data,
    enabledModuleSet,
  );
  if (!businessContext) {
    return {
      success: false,
      message: "We couldn't validate your business data. Please try again.",
    };
  }

  if (hasServiceModules && serviceResult.data && !serviceResult.error) {
    businessContext.serviceOperations = serviceResult.data;
  }
  if (hasConsultingModules && consultingResult.data && !consultingResult.error) {
    businessContext.consultingOperations = consultingResult.data;
  }
  if (hasAgencyModules && agencyResult.data && !agencyResult.error) {
    businessContext.agencyOperations = agencyResult.data;
  }
  if (hasManufacturingModules && mfgResult.data && !mfgResult.error) {
    businessContext.manufacturingOperations = mfgResult.data;
  }
  if (hasRestaurantModules) {
    const nowMs = Date.now();
    const tickets = kitchenResult.data ?? [];
    const tables = tablesResult.data ?? [];
    const reservations = reservationsResult.data ?? [];
    const serviceConfigs = restaurantServiceConfigsResult.data ?? [];

    const activeTickets = tickets.filter(
      (t) => t.status === "queued" || t.status === "preparing",
    );
    const delayedTickets = activeTickets.filter((t) => {
      const elapsedMin = Math.round(
        (nowMs - new Date(t.queued_at).getTime()) / 60_000,
      );
      return elapsedMin > t.target_prep_minutes;
    });

    businessContext.restaurantOperations = {
      kitchenSummary: enabledModuleSet.has("kitchen")
        ? {
            queued: tickets.filter((t) => t.status === "queued").length,
            preparing: tickets.filter((t) => t.status === "preparing").length,
            readyToServe: tickets.filter((t) => t.status === "ready").length,
            served: tickets.filter((t) => t.status === "served").length,
            delayedActiveCount: delayedTickets.length,
            rushActiveCount: activeTickets.filter((t) => t.priority === "rush")
              .length,
          }
        : undefined,
      tableSummary: enabledModuleSet.has("tables")
        ? {
            totalTables: tables.length,
            available: tables.filter((t) => t.status === "available").length,
            occupied: tables.filter((t) => t.status === "occupied").length,
            reserved: tables.filter((t) => t.status === "reserved").length,
            cleaning: tables.filter((t) => t.status === "cleaning").length,
            totalSeats: tables.reduce((sum, t) => sum + t.capacity, 0),
          }
        : undefined,
      upcomingReservations: enabledModuleSet.has("tables")
        ? {
            activeCount: reservations.filter(
              (r) =>
                r.status === "pending" ||
                r.status === "confirmed" ||
                r.status === "seated",
            ).length,
            seatedGuests: reservations
              .filter((r) => r.status === "seated")
              .reduce((sum, r) => sum + r.party_size, 0),
            nextBookings: reservations
              .filter((r) => r.status === "pending" || r.status === "confirmed")
              .slice(0, 5),
          }
        : undefined,
      serviceChannels: enabledModuleSet.has("restaurant-services")
        ? serviceConfigs
        : undefined,
    };
  }
  if (hasEcommerceModules) {
    const shipments = shipmentsResult.data ?? [];
    const returns = returnsResult.data ?? [];
    const txns = paymentsResult.data ?? [];
    businessContext.ecommerceOperations = {
      fulfillmentSummary: enabledModuleSet.has("fulfillment")
        ? {
            totalShipments: shipments.length,
            packedOrUnfulfilled: shipments.filter(
              (s) => s.status === "unfulfilled" || s.status === "packed",
            ).length,
            inTransit: shipments.filter(
              (s) => s.status === "shipped" || s.status === "in_transit",
            ).length,
            delivered: shipments.filter((s) => s.status === "delivered").length,
            failed: shipments.filter((s) => s.status === "failed").length,
          }
        : undefined,
      returnsSummary: enabledModuleSet.has("returns")
        ? {
            totalReturns: returns.length,
            openReturns: returns.filter(
              (r) => r.status === "requested" || r.status === "approved",
            ).length,
            refundedCount: returns.filter((r) => r.status === "refunded")
              .length,
            totalRefundedAmount: returns
              .filter((r) => r.status === "refunded")
              .reduce((sum, r) => sum + Number(r.refund_amount), 0),
          }
        : undefined,
      paymentsSummary: enabledModuleSet.has("payments")
        ? {
            totalTransactions: txns.length,
            succeededCount: txns.filter((t) => t.status === "succeeded").length,
            pendingCount: txns.filter((t) => t.status === "pending").length,
            failedCount: txns.filter((t) => t.status === "failed").length,
            totalCollected: txns
              .filter(
                (t) =>
                  t.status === "succeeded" ||
                  t.status === "partially_refunded" ||
                  t.status === "refunded",
              )
              .reduce((sum, t) => sum + Number(t.amount), 0),
            totalRefunded: txns.reduce(
              (sum, t) => sum + Number(t.refunded_amount),
              0,
            ),
          }
        : undefined,
    };
  }

  return getAssistantAnswer({
    context: businessContext,
    history: parsed.data.history,
    question: parsed.data.question,
  });
}
