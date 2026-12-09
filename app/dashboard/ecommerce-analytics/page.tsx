import { redirect } from "next/navigation";
import { EcommerceAnalyticsDashboard } from "@/components/ecommerce/ecommerce-analytics-dashboard";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function EcommerceAnalyticsPage() {
  const context = await getActiveBusinessContext("ecommerce-analytics");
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
    shipmentsResult,
    returnsResult,
    customersResult,
  ] = await Promise.all([
    context.supabase
      .from("orders")
      .select(
        "id, order_number, customer_id, total_amount, amount_paid, status, payment_status, order_date",
      )
      .eq("business_id", context.businessId)
      .order("order_date", { ascending: false }),
    context.supabase
      .from("order_items")
      .select("order_id, product_id, product_name, product_sku, quantity, line_total")
      .eq("business_id", context.businessId),
    context.supabase
      .from("products")
      .select(
        "id, name, sku, selling_price, cost_price, available_stock, low_stock_threshold, is_active",
      )
      .eq("business_id", context.businessId)
      .order("name", { ascending: true }),
    context.supabase
      .from("order_shipments")
      .select("order_id, carrier, shipping_cost, status")
      .eq("business_id", context.businessId),
    context.supabase
      .from("order_returns")
      .select("order_id, refund_amount, status, created_at")
      .eq("business_id", context.businessId),
    context.supabase
      .from("customers")
      .select("id, name, email, total_orders, total_spending")
      .eq("business_id", context.businessId)
      .order("total_spending", { ascending: false }),
  ]);

  const loadError =
    ordersResult.error?.message ??
    orderItemsResult.error?.message ??
    productsResult.error?.message ??
    shipmentsResult.error?.message ??
    returnsResult.error?.message ??
    customersResult.error?.message ??
    null;

  return (
    <EcommerceAnalyticsDashboard
      customers={(customersResult.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        totalOrders: c.total_orders,
        totalSpending: Number(c.total_spending),
      }))}
      loadError={loadError}
      orderItems={(orderItemsResult.data ?? []).map((i) => ({
        orderId: i.order_id,
        productId: i.product_id,
        productName: i.product_name,
        productSku: i.product_sku,
        quantity: i.quantity,
        lineTotal: Number(i.line_total),
      }))}
      orders={(ordersResult.data ?? []).map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        customerId: o.customer_id,
        totalAmount: Number(o.total_amount),
        amountPaid: Number(o.amount_paid),
        status: o.status,
        paymentStatus: o.payment_status,
        orderDate: o.order_date,
      }))}
      products={(productsResult.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        sellingPrice: Number(p.selling_price),
        costPrice: Number(p.cost_price),
        availableStock: p.available_stock,
        lowStockThreshold: p.low_stock_threshold,
        isActive: p.is_active,
      }))}
      returns={(returnsResult.data ?? []).map((r) => ({
        orderId: r.order_id,
        refundAmount: Number(r.refund_amount),
        status: r.status,
        createdAt: r.created_at,
      }))}
      shipments={(shipmentsResult.data ?? []).map((s) => ({
        orderId: s.order_id,
        carrier: s.carrier,
        shippingCost: Number(s.shipping_cost),
        status: s.status,
      }))}
    />
  );
}
