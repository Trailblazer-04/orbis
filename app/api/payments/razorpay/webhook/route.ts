import { NextResponse } from "next/server";
import { verifyRazorpayWebhookSignature } from "@/lib/payments/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

type RazorpayWebhookPayload = {
  event?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        amount_refunded?: number;
        error_description?: string | null;
        error_reason?: string | null;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        notes?: Record<string, string>;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
      };
    };
  };
};

export async function POST(request: Request) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "RAZORPAY_WEBHOOK_SECRET is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json(
      { error: "Invalid Razorpay webhook signature." },
      { status: 400 },
    );
  }

  let body: RazorpayWebhookPayload;
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const eventType = body.event ?? "";
  const paymentEntity = body.payload?.payment?.entity;
  const orderEntity = body.payload?.order?.entity;
  const refundEntity = body.payload?.refund?.entity;

  const eventId =
    request.headers.get("x-razorpay-event-id")?.trim() ||
    `${eventType}_${refundEntity?.id ?? paymentEntity?.id ?? orderEntity?.id ?? ""}_${body.created_at ?? ""}`;

  if (!eventType || !eventId) {
    return NextResponse.json({ received: true });
  }

  const admin = createAdminClient();
  const notes = paymentEntity?.notes ?? orderEntity?.notes ?? {};
  const businessId = notes.business_id;
  const transactionId = notes.transaction_id;

  if (
    (eventType === "payment.captured" || eventType === "order.paid") &&
    businessId &&
    transactionId
  ) {
    await admin.rpc("record_payment_transaction_status", {
      p_business_id: businessId,
      p_transaction_id: transactionId,
      p_next_status: "succeeded",
      p_provider_reference: paymentEntity?.id ?? orderEntity?.id ?? null,
      p_event_id: eventId,
      p_event_type: eventType,
    });
  } else if (eventType === "payment.failed" && businessId && transactionId) {
    await admin.rpc("record_payment_transaction_status", {
      p_business_id: businessId,
      p_transaction_id: transactionId,
      p_next_status: "failed",
      p_provider_reference: paymentEntity?.id ?? null,
      p_failure_reason:
        paymentEntity?.error_description ??
        paymentEntity?.error_reason ??
        "Payment failed at Razorpay.",
      p_event_id: eventId,
      p_event_type: eventType,
    });
  } else if (
    (eventType === "refund.created" || eventType === "refund.processed") &&
    refundEntity?.payment_id
  ) {
    const { data: txn } = await admin
      .from("payment_transactions")
      .select("id, business_id, amount, refunded_amount")
      .eq("provider", "razorpay")
      .eq("provider_reference", refundEntity.payment_id)
      .maybeSingle();

    if (txn) {
      const cumulativeRefunded =
        typeof paymentEntity?.amount_refunded === "number"
          ? paymentEntity.amount_refunded / 100
          : Number(txn.refunded_amount) +
            (typeof refundEntity.amount === "number"
              ? refundEntity.amount / 100
              : 0);
      const delta = Math.max(
        0,
        cumulativeRefunded - Number(txn.refunded_amount),
      );

      if (delta > 0) {
        await admin.rpc("record_payment_transaction_status", {
          p_business_id: txn.business_id,
          p_transaction_id: txn.id,
          p_next_status:
            cumulativeRefunded >= Number(txn.amount)
              ? "refunded"
              : "partially_refunded",
          p_refund_amount: delta,
          p_event_id: eventId,
          p_event_type: eventType,
        });
      }
    }
  }

  return NextResponse.json({ received: true });
}
