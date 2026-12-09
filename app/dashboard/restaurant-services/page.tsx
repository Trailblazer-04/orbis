import { redirect } from "next/navigation";
import { RestaurantServiceManagement } from "@/components/restaurant/restaurant-service-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  RestaurantServiceConfigRecord,
  RestaurantServiceType,
  ServiceChannelOrderRecord,
} from "@/lib/validations/restaurant";

const defaultConfigs: Record<
  RestaurantServiceType,
  RestaurantServiceConfigRecord
> = {
  dine_in: {
    serviceType: "dine_in",
    isEnabled: true,
    defaultPrepMinutes: 20,
    serviceFee: 0,
    notes: null,
  },
  takeaway: {
    serviceType: "takeaway",
    isEnabled: true,
    defaultPrepMinutes: 15,
    serviceFee: 0,
    notes: null,
  },
  delivery: {
    serviceType: "delivery",
    isEnabled: true,
    defaultPrepMinutes: 30,
    serviceFee: 0,
    notes: null,
  },
};

export default async function RestaurantServicesPage() {
  const context = await getActiveBusinessContext("restaurant-services");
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

  const [configsResult, ordersResult, tablesResult, kitchenResult] =
    await Promise.all([
      context.supabase
        .from("restaurant_service_configs")
        .select("*")
        .eq("business_id", context.businessId),
      context.supabase
        .from("orders")
        .select(
          "id, order_number, customer_name, service_type, delivery_address, service_fee, total_amount, amount_paid, status, payment_status, order_date",
        )
        .eq("business_id", context.businessId)
        .order("created_at", { ascending: false })
        .limit(250),
      context.supabase
        .from("dining_tables")
        .select("table_number, current_order_id")
        .eq("business_id", context.businessId)
        .not("current_order_id", "is", null),
      context.supabase
        .from("kitchen_tickets")
        .select("order_id, status")
        .eq("business_id", context.businessId),
    ]);

  const loadError =
    configsResult.error?.message ??
    ordersResult.error?.message ??
    tablesResult.error?.message ??
    kitchenResult.error?.message ??
    null;

  const configMap = new Map<
    RestaurantServiceType,
    RestaurantServiceConfigRecord
  >(Object.entries(defaultConfigs) as [RestaurantServiceType, RestaurantServiceConfigRecord][]);

  for (const row of configsResult.data ?? []) {
    configMap.set(row.service_type, {
      serviceType: row.service_type,
      isEnabled: row.is_enabled,
      defaultPrepMinutes: row.default_prep_minutes,
      serviceFee: Number(row.service_fee),
      notes: row.notes,
    });
  }

  const tableByOrderId = new Map<string, string>();
  for (const t of tablesResult.data ?? []) {
    if (t.current_order_id) {
      tableByOrderId.set(t.current_order_id, t.table_number);
    }
  }

  const kitchenStatusByOrderId = new Map<string, string>();
  for (const k of kitchenResult.data ?? []) {
    kitchenStatusByOrderId.set(k.order_id, k.status);
  }

  const orders: ServiceChannelOrderRecord[] = (ordersResult.data ?? []).map(
    (row) => ({
      id: row.id,
      orderNumber: row.order_number,
      customerName: row.customer_name,
      serviceType: row.service_type ?? "dine_in",
      deliveryAddress: row.delivery_address,
      serviceFee: Number(row.service_fee ?? 0),
      totalAmount: Number(row.total_amount),
      amountPaid: Number(row.amount_paid),
      status: row.status,
      paymentStatus: row.payment_status,
      orderDate: row.order_date,
      tableNumber: tableByOrderId.get(row.id) ?? null,
      kitchenStatus: kitchenStatusByOrderId.get(row.id) ?? null,
    }),
  );

  return (
    <RestaurantServiceManagement
      canConfigure={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      configs={[
        configMap.get("dine_in")!,
        configMap.get("takeaway")!,
        configMap.get("delivery")!,
      ]}
      loadError={loadError}
      orders={orders}
    />
  );
}
