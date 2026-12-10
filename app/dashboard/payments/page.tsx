import { redirect } from "next/navigation";
import { PaymentsManagement } from "@/components/ecommerce/payments-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  isRazorpayConfigured,
  isRazorpayWebhookConfigured,
} from "@/lib/payments/razorpay";
import type {
  PaymentGatewayConfigRecord,
  PaymentTransactionRecord,
  PaymentWebhookEventRecord,
} from "@/lib/validations/ecommerce";

export default async function PaymentsPage() {
  const context = await getActiveBusinessContext("payments");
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

  const [configResult, txnsResult, webhooksResult, ordersResult] =
    await Promise.all([
      context.supabase
        .from("payment_gateway_configs")
        .select("*")
        .eq("business_id", context.businessId)
        .maybeSingle(),
      context.supabase
        .from("payment_transactions")
        .select("*")
        .eq("business_id", context.businessId)
        .order("created_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("payment_webhook_events")
        .select("*")
        .eq("business_id", context.businessId)
        .order("processed_at", { ascending: false })
        .limit(50),
      context.supabase
        .from("orders")
        .select("id, order_number, customer_name")
        .eq("business_id", context.businessId),
    ]);

  const loadError =
    configResult.error?.message ??
    txnsResult.error?.message ??
    webhooksResult.error?.message ??
    ordersResult.error?.message ??
    null;

  const orderById = new Map(
    (ordersResult.data ?? []).map((o) => [o.id, o]),
  );

  const config: PaymentGatewayConfigRecord = configResult.data
    ? {
        businessId: configResult.data.business_id,
        provider: configResult.data.provider,
        isEnabled: configResult.data.is_enabled,
        currency: configResult.data.currency,
        sandboxMode: configResult.data.sandbox_mode,
      }
    : {
        businessId: context.businessId,
        provider: "sandbox",
        isEnabled: true,
        currency: "USD",
        sandboxMode: true,
      };

  const transactions: PaymentTransactionRecord[] = (txnsResult.data ?? []).map(
    (row) => {
      const order = orderById.get(row.order_id);
      return {
        id: row.id,
        businessId: row.business_id,
        transactionNumber: row.transaction_number,
        orderId: row.order_id,
        orderNumber: order?.order_number ?? "Order",
        customerName: order?.customer_name ?? "Customer",
        provider: row.provider,
        providerReference: row.provider_reference,
        amount: Number(row.amount),
        refundedAmount: Number(row.refunded_amount),
        currency: row.currency,
        status: row.status,
        failureReason: row.failure_reason,
        paidAt: row.paid_at,
        failedAt: row.failed_at,
        refundedAt: row.refunded_at,
        createdAt: row.created_at,
      };
    },
  );

  const webhookEvents: PaymentWebhookEventRecord[] = (
    webhooksResult.data ?? []
  ).map((row) => ({
    id: row.id,
    provider: row.provider,
    providerEventId: row.provider_event_id,
    eventType: row.event_type,
    processedAt: row.processed_at,
  }));

  return (
    <PaymentsManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      config={config}
      loadError={loadError}
      razorpayConfigured={isRazorpayConfigured()}
      razorpayWebhookConfigured={isRazorpayWebhookConfigured()}
      transactions={transactions}
      webhookEvents={webhookEvents}
    />
  );
}
