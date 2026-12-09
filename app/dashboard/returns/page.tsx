import { redirect } from "next/navigation";
import { ReturnsManagement } from "@/components/ecommerce/returns-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  OrderReturnItemRecord,
  OrderReturnRecord,
} from "@/lib/validations/ecommerce";

export default async function ReturnsPage() {
  const context = await getActiveBusinessContext("returns");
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

  const [returnsResult, returnItemsResult, ordersResult, orderItemsResult] =
    await Promise.all([
      context.supabase
        .from("order_returns")
        .select("*")
        .eq("business_id", context.businessId)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("order_return_items")
        .select("*")
        .eq("business_id", context.businessId),
      context.supabase
        .from("orders")
        .select("id, order_number, customer_name, total_amount, status")
        .eq("business_id", context.businessId)
        .neq("status", "cancelled")
        .order("order_date", { ascending: false }),
      context.supabase
        .from("order_items")
        .select(
          "order_id, product_id, product_name, product_sku, quantity, unit_price",
        )
        .eq("business_id", context.businessId),
    ]);

  const loadError =
    returnsResult.error?.message ??
    returnItemsResult.error?.message ??
    ordersResult.error?.message ??
    orderItemsResult.error?.message ??
    null;

  const orderById = new Map(
    (ordersResult.data ?? []).map((o) => [o.id, o]),
  );

  const itemsByReturnId = new Map<string, OrderReturnItemRecord[]>();
  for (const row of returnItemsResult.data ?? []) {
    const list = itemsByReturnId.get(row.return_id) ?? [];
    list.push({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      productSku: row.product_sku,
      quantity: row.quantity,
    });
    itemsByReturnId.set(row.return_id, list);
  }

  const returns: OrderReturnRecord[] = (returnsResult.data ?? []).map((row) => {
    const order = orderById.get(row.order_id);
    return {
      id: row.id,
      businessId: row.business_id,
      returnNumber: row.return_number,
      orderId: row.order_id,
      orderNumber: order?.order_number ?? "Order",
      customerName: order?.customer_name ?? "Customer",
      reason: row.reason,
      status: row.status,
      refundAmount: Number(row.refund_amount),
      restockInventory: row.restock_inventory,
      stockRestocked: row.stock_restocked,
      notes: row.notes,
      resolvedAt: row.resolved_at,
      createdAt: row.created_at,
      items: itemsByReturnId.get(row.id) ?? [],
    };
  });

  const orderItemsByOrderId = new Map<
    string,
    {
      productId: string;
      productName: string;
      productSku: string;
      quantity: number;
      unitPrice: number;
    }[]
  >();
  for (const item of orderItemsResult.data ?? []) {
    const list = orderItemsByOrderId.get(item.order_id) ?? [];
    list.push({
      productId: item.product_id,
      productName: item.product_name,
      productSku: item.product_sku,
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
    });
    orderItemsByOrderId.set(item.order_id, list);
  }

  const orders = (ordersResult.data ?? []).map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    customerName: o.customer_name,
    totalAmount: Number(o.total_amount),
    items: orderItemsByOrderId.get(o.id) ?? [],
  }));

  return (
    <ReturnsManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      loadError={loadError}
      orders={orders}
      returns={returns}
    />
  );
}
