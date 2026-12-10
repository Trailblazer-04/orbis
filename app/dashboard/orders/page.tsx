import { redirect } from "next/navigation";
import {
  OrderManagement,
  type OrderOperationsSummary,
} from "@/components/orders/order-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  KitchenTicketItem,
  KitchenTicketRecord,
  RestaurantServiceType,
} from "@/lib/validations/restaurant";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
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

  const isRestaurantBusiness = context.industryKey === "restaurant";
  const isRestaurantServiceEnabled =
    context.enabledModuleKeys.includes("restaurant-services");
  const hasFulfillment = context.enabledModuleKeys.includes("fulfillment");
  const hasPayments = context.enabledModuleKeys.includes("payments");
  const hasReturns = context.enabledModuleKeys.includes("returns");

  const [
    ordersResult,
    customersResult,
    productsResult,
    serviceConfigsResult,
    shipmentsResult,
    paymentsResult,
    returnsResult,
    kitchenTicketsResult,
    teamResult,
  ] = await Promise.all([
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
      .select(
        "id, name, sku, selling_price, available_stock, low_stock_threshold, is_active",
      )
      .eq("business_id", context.businessId)
      .order("name", { ascending: true }),
    isRestaurantServiceEnabled
      ? context.supabase
          .from("restaurant_service_configs")
          .select("service_type, is_enabled")
          .eq("business_id", context.businessId)
      : Promise.resolve({ data: null, error: null }),
    hasFulfillment
      ? context.supabase
          .from("order_shipments")
          .select("order_id, carrier, tracking_number, shipping_method, status")
          .eq("business_id", context.businessId)
      : Promise.resolve({ data: null, error: null }),
    hasPayments
      ? context.supabase
          .from("payment_transactions")
          .select(
            "order_id, transaction_number, provider, provider_reference, status, amount, refunded_amount",
          )
          .eq("business_id", context.businessId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null, error: null }),
    hasReturns
      ? context.supabase
          .from("order_returns")
          .select("order_id, return_number, status, refund_amount")
          .eq("business_id", context.businessId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null, error: null }),
    isRestaurantBusiness
      ? context.supabase
          .from("kitchen_tickets")
          .select("*")
          .eq("business_id", context.businessId)
          .order("queued_at", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    isRestaurantBusiness
      ? context.supabase.rpc("get_business_team_members", {
          p_business_id: context.businessId,
        })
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

  const orderOperationsByOrderId: Record<string, OrderOperationsSummary> = {};
  for (const s of shipmentsResult.data ?? []) {
    orderOperationsByOrderId[s.order_id] = {
      ...(orderOperationsByOrderId[s.order_id] ?? { returns: [] }),
      shipment: {
        carrier: s.carrier,
        trackingNumber: s.tracking_number,
        shippingMethod: s.shipping_method,
        status: s.status,
      },
    };
  }
  for (const p of paymentsResult.data ?? []) {
    if (!orderOperationsByOrderId[p.order_id]?.payment) {
      orderOperationsByOrderId[p.order_id] = {
        ...(orderOperationsByOrderId[p.order_id] ?? { returns: [] }),
        payment: {
          transactionNumber: p.transaction_number,
          provider: p.provider,
          providerReference: p.provider_reference,
          status: p.status,
          refundedAmount: Number(p.refunded_amount),
        },
      };
    }
  }
  for (const r of returnsResult.data ?? []) {
    const existing = orderOperationsByOrderId[r.order_id] ?? { returns: [] };
    existing.returns.push({
      returnNumber: r.return_number,
      status: r.status,
      refundAmount: Number(r.refund_amount),
    });
    orderOperationsByOrderId[r.order_id] = existing;
  }

  const orderById = new Map(
    (ordersResult.data ?? []).map((order) => [order.id, order]),
  );
  const productById = new Map(
    (productsResult.data ?? []).map((product) => [product.id, product]),
  );
  const ticketItemsByOrderId = new Map<string, KitchenTicketItem[]>();
  for (const item of itemsResult.data ?? []) {
    const product = productById.get(item.product_id);
    const availableStock = product?.available_stock ?? 0;
    const threshold = product?.low_stock_threshold ?? 0;
    const list = ticketItemsByOrderId.get(item.order_id) ?? [];
    list.push({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      productSku: item.product_sku,
      quantity: item.quantity,
      availableStock,
      isLowStock: product ? availableStock <= threshold : false,
    });
    ticketItemsByOrderId.set(item.order_id, list);
  }

  const kitchenTickets: KitchenTicketRecord[] = isRestaurantBusiness
    ? (kitchenTicketsResult.data ?? [])
        .map((row): KitchenTicketRecord | null => {
          const order = orderById.get(row.order_id);
          if (!order) return null;
          return {
            id: row.id,
            businessId: row.business_id,
            orderId: row.order_id,
            orderNumber: order.order_number,
            customerName: order.customer_name,
            orderStatus: order.status,
            paymentStatus: order.payment_status,
            totalAmount: Number(order.total_amount),
            status: row.status,
            priority: row.priority,
            station: row.station,
            tableOrChannel: row.table_or_channel,
            targetPrepMinutes: row.target_prep_minutes,
            assignedCook: row.assigned_cook,
            kitchenNotes: row.kitchen_notes,
            queuedAt: row.queued_at,
            prepStartedAt: row.prep_started_at,
            readyAt: row.ready_at,
            servedAt: row.served_at,
            items: ticketItemsByOrderId.get(row.order_id) ?? [],
          };
        })
        .filter((ticket): ticket is KitchenTicketRecord => ticket !== null)
    : [];

  const staffNames = Array.from(
    new Set(
      (teamResult.data ?? [])
        .map((member) => member.full_name?.trim() || member.email?.trim() || "")
        .filter(Boolean),
    ),
  );

  return (
    <OrderManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={customersResult.data ?? []}
      enabledServiceTypes={enabledServiceTypes}
      initialTab={
        isRestaurantBusiness && tab === "kitchen" ? "kitchen" : "orders"
      }
      isRestaurantBusiness={isRestaurantBusiness}
      items={itemsResult.data ?? []}
      kitchenLoadError={
        kitchenTicketsResult.error?.message ?? teamResult.error?.message ?? null
      }
      kitchenTickets={kitchenTickets}
      loadError={loadError}
      orderOperationsByOrderId={orderOperationsByOrderId}
      orders={ordersResult.data ?? []}
      products={productsResult.data ?? []}
      staffNames={staffNames}
    />
  );
}
