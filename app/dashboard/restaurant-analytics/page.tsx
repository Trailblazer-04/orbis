import { redirect } from "next/navigation";
import { RestaurantAnalyticsDashboard } from "@/components/restaurant/restaurant-analytics-dashboard";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function RestaurantAnalyticsPage() {
  const context = await getActiveBusinessContext("restaurant-analytics");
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

  const [
    ordersResult,
    orderItemsResult,
    productsResult,
    movementsResult,
    customersResult,
  ] = await Promise.all([
    context.supabase
      .from("orders")
      .select(
        "id, order_number, customer_id, customer_name, total_amount, amount_paid, discount_amount, status, payment_status, order_date, created_at",
      )
      .eq("business_id", context.businessId)
      .order("order_date", { ascending: false }),
    context.supabase
      .from("order_items")
      .select(
        "id, order_id, product_id, product_name, product_sku, quantity, unit_price, line_total",
      )
      .eq("business_id", context.businessId),
    context.supabase
      .from("products")
      .select(
        "id, name, sku, category, selling_price, cost_price, available_stock, low_stock_threshold, is_active, item_type",
      )
      .eq("business_id", context.businessId)
      .order("name", { ascending: true }),
    context.supabase
      .from("inventory_movements")
      .select(
        "id, product_id, product_name, product_sku, movement_type, change_quantity, reason, created_at",
      )
      .eq("business_id", context.businessId)
      .order("created_at", { ascending: false })
      .limit(1000),
    context.supabase
      .from("customers")
      .select("id, name, email, total_orders, total_spending, created_at")
      .eq("business_id", context.businessId)
      .order("total_spending", { ascending: false }),
  ]);

  const loadError =
    ordersResult.error?.message ??
    orderItemsResult.error?.message ??
    productsResult.error?.message ??
    movementsResult.error?.message ??
    customersResult.error?.message ??
    null;

  return (
    <RestaurantAnalyticsDashboard
      customers={(customersResult.data ?? []).map((c) => ({
        id: c.id,
        fullName: c.name,
        email: c.email,
        totalOrders: c.total_orders,
        totalSpending: Number(c.total_spending),
        createdAt: c.created_at,
      }))}
      loadError={loadError}
      movements={(movementsResult.data ?? []).map((m) => ({
        id: m.id,
        productId: m.product_id,
        productName: m.product_name,
        productSku: m.product_sku,
        movementType: m.movement_type,
        changeQuantity: m.change_quantity,
        reason: m.reason,
        createdAt: m.created_at,
      }))}
      orderItems={(orderItemsResult.data ?? []).map((item) => ({
        id: item.id,
        orderId: item.order_id,
        productId: item.product_id,
        productName: item.product_name,
        productSku: item.product_sku,
        quantity: item.quantity,
        unitPrice: Number(item.unit_price),
        lineTotal: Number(item.line_total),
      }))}
      orders={(ordersResult.data ?? []).map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        customerId: o.customer_id,
        customerName: o.customer_name,
        totalAmount: Number(o.total_amount),
        amountPaid: Number(o.amount_paid),
        discountAmount: Number(o.discount_amount),
        status: o.status,
        paymentStatus: o.payment_status,
        orderDate: o.order_date,
        createdAt: o.created_at,
      }))}
      products={(productsResult.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category,
        sellingPrice: Number(p.selling_price),
        costPrice: Number(p.cost_price),
        availableStock: p.available_stock,
        lowStockThreshold: p.low_stock_threshold,
        isActive: p.is_active,
        itemType: p.item_type,
      }))}
    />
  );
}
