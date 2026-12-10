import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

export function isRazorpayConfigured() {
  return Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() &&
      process.env.RAZORPAY_KEY_SECRET?.trim(),
  );
}

export function isRazorpayWebhookConfigured() {
  return Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim());
}

export function getRazorpayKeyId() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  if (!keyId) {
    throw new Error("RAZORPAY_KEY_ID is not configured.");
  }
  return keyId;
}

function getRazorpayAuthHeader() {
  const keyId = getRazorpayKeyId();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    throw new Error("RAZORPAY_KEY_SECRET is not configured.");
  }
  const encoded = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  return `Basic ${encoded}`;
}

export async function createRazorpayOrder(params: {
  amount: number;
  currency: string;
  receipt: string;
  notes: {
    business_id: string;
    order_id: string;
    transaction_id: string;
  };
}) {
  const amountSubunits = Math.round(params.amount * 100);
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: getRazorpayAuthHeader(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountSubunits,
      currency: params.currency.toUpperCase(),
      receipt: params.receipt.slice(0, 40),
      notes: params.notes,
    }),
  });

  const payload = (await response.json()) as {
    id?: string;
    amount?: number;
    currency?: string;
    error?: { description?: string; reason?: string };
  };

  if (!response.ok || !payload.id) {
    throw new Error(
      payload.error?.description ??
        payload.error?.reason ??
        "Failed to create Razorpay order.",
    );
  }

  return {
    razorpayOrderId: payload.id,
    amountSubunits: payload.amount ?? amountSubunits,
    currency: payload.currency ?? params.currency.toUpperCase(),
  };
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    return false;
  }

  const expected = createHmac("sha256", keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(params.razorpaySignature.trim(), "hex");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
) {
  if (!signatureHeader) return false;
  const expected = createHmac("sha256", webhookSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(signatureHeader.trim(), "hex");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

export async function createRazorpayRefund(params: {
  paymentId: string;
  amount: number;
  notes?: Record<string, string>;
}) {
  const amountSubunits = Math.round(params.amount * 100);
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}/refund`,
    {
      method: "POST",
      headers: {
        Authorization: getRazorpayAuthHeader(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountSubunits,
        notes: params.notes,
      }),
    },
  );

  const payload = (await response.json()) as {
    id?: string;
    status?: string;
    amount?: number;
    error?: { description?: string; reason?: string };
  };

  if (!response.ok || !payload.id) {
    throw new Error(
      payload.error?.description ??
        payload.error?.reason ??
        "Razorpay refund failed.",
    );
  }

  return payload;
}
