import { redirect } from "next/navigation";
import { KitchenManagement } from "@/components/restaurant/kitchen-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  KitchenTicketItem,
  KitchenTicketRecord,
} from "@/lib/validations/restaurant";

export default async function KitchenPage() {
  const context = await getActiveBusinessContext("kitchen");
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

  const [ticketsResult, ordersResult, itemsResult, productsResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("kitchen_tickets")
        .select("*")
        .eq("business_id", context.businessId)
        .order("queued_at", { ascending: true }),
      context.supabase
        .from("orders")
        .select(
          "id, order_number, customer_name, status, payment_status, total_amount",
        )
        .eq("business_id", context.businessId),
      context.supabase
        .from("order_items")
        .select("id, order_id, product_id, product_name, product_sku, quantity")
        .eq("business_id", context.businessId),
      context.supabase
        .from("products")
        .select("id, available_stock, low_stock_threshold")
        .eq("business_id", context.businessId),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    ticketsResult.error?.message ??
    ordersResult.error?.message ??
    itemsResult.error?.message ??
    productsResult.error?.message ??
    teamResult.error?.message ??
    null;

  const orderById = new Map(
    (ordersResult.data ?? []).map((order) => [order.id, order]),
  );
  const productById = new Map(
    (productsResult.data ?? []).map((p) => [p.id, p]),
  );

  const itemsByOrderId = new Map<string, KitchenTicketItem[]>();
  for (const item of itemsResult.data ?? []) {
    const product = productById.get(item.product_id);
    const availableStock = product?.available_stock ?? 0;
    const threshold = product?.low_stock_threshold ?? 0;
    const list = itemsByOrderId.get(item.order_id) ?? [];
    list.push({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      productSku: item.product_sku,
      quantity: item.quantity,
      availableStock,
      isLowStock: product ? availableStock <= threshold : false,
    });
    itemsByOrderId.set(item.order_id, list);
  }

  const tickets: KitchenTicketRecord[] = (ticketsResult.data ?? [])
    .map((row): KitchenTicketRecord | null => {
      const order = orderById.get(row.order_id);
      if (!order) {
        return null;
      }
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
        items: itemsByOrderId.get(row.order_id) ?? [],
      };
    })
    .filter((item): item is KitchenTicketRecord => item !== null);

  const staffNames = (teamResult.data ?? []).map(
    (member) =>
      member.full_name?.trim() ||
      member.email?.split("@")[0] ||
      "Kitchen Staff",
  );

  return (
    <KitchenManagement
      loadError={loadError}
      staffNames={staffNames}
      tickets={tickets}
    />
  );
}
