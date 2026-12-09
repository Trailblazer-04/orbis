import { redirect } from "next/navigation";
import { FulfillmentManagement } from "@/components/ecommerce/fulfillment-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type { OrderShipmentRecord } from "@/lib/validations/ecommerce";

export default async function FulfillmentPage() {
  const context = await getActiveBusinessContext("fulfillment");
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

  const [ordersResult, shipmentsResult] = await Promise.all([
    context.supabase
      .from("orders")
      .select(
        "id, order_number, customer_name, status, payment_status, total_amount, order_date",
      )
      .eq("business_id", context.businessId)
      .neq("status", "cancelled")
      .order("order_date", { ascending: false }),
    context.supabase
      .from("order_shipments")
      .select("*")
      .eq("business_id", context.businessId),
  ]);

  const loadError =
    ordersResult.error?.message ?? shipmentsResult.error?.message ?? null;

  const shipmentByOrderId = new Map(
    (shipmentsResult.data ?? []).map((s) => [s.order_id, s]),
  );

  const records: OrderShipmentRecord[] = (ordersResult.data ?? []).map(
    (order) => {
      const shipment = shipmentByOrderId.get(order.id);
      const fallbackStatus =
        order.status === "delivered"
          ? "delivered"
          : order.status === "shipped"
            ? "shipped"
            : "unfulfilled";
      return {
        id: shipment?.id ?? order.id,
        businessId: context.businessId,
        orderId: order.id,
        orderNumber: order.order_number,
        customerName: order.customer_name,
        orderStatus: order.status,
        paymentStatus: order.payment_status,
        totalAmount: Number(order.total_amount),
        orderDate: order.order_date,
        carrier: shipment?.carrier ?? "",
        trackingNumber: shipment?.tracking_number ?? null,
        shippingMethod: shipment?.shipping_method ?? "Standard",
        shippingAddress: shipment?.shipping_address ?? "",
        shippingCost: Number(shipment?.shipping_cost ?? 0),
        status: shipment?.status ?? fallbackStatus,
        notes: shipment?.notes ?? null,
        shippedAt: shipment?.shipped_at ?? null,
        deliveredAt: shipment?.delivered_at ?? null,
      };
    },
  );

  return (
    <FulfillmentManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      loadError={loadError}
      records={records}
    />
  );
}
