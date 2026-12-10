import { z } from "zod";

export const fulfillmentStatusSchema = z.enum([
  "unfulfilled",
  "packed",
  "shipped",
  "in_transit",
  "delivered",
  "failed",
]);
export type FulfillmentStatus = z.infer<typeof fulfillmentStatusSchema>;

export const upsertShipmentSchema = z.object({
  orderId: z.string().uuid("Choose an order."),
  carrier: z
    .string()
    .trim()
    .min(1, "Carrier is required.")
    .max(80, "Carrier must be 80 characters or fewer."),
  trackingNumber: z
    .string()
    .trim()
    .max(120, "Tracking number must be 120 characters or fewer.")
    .transform((value) => value || null),
  shippingMethod: z
    .string()
    .trim()
    .min(1, "Shipping method is required.")
    .max(60, "Shipping method must be 60 characters or fewer."),
  shippingAddress: z
    .string()
    .trim()
    .min(2, "Shipping address is required.")
    .max(300, "Shipping address must be 300 characters or fewer."),
  shippingCost: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid shipping cost.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Cost cannot be negative."),
  status: fulfillmentStatusSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer.")
    .transform((value) => value || null),
});

export interface OrderShipmentRecord {
  id: string;
  businessId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  orderStatus: string;
  paymentStatus: string;
  totalAmount: number;
  orderDate: string;
  carrier: string;
  trackingNumber: string | null;
  shippingMethod: string;
  shippingAddress: string;
  shippingCost: number;
  status: FulfillmentStatus;
  notes: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

export const returnStatusSchema = z.enum([
  "requested",
  "approved",
  "received",
  "refunded",
  "rejected",
]);
export type ReturnStatus = z.infer<typeof returnStatusSchema>;

export const createReturnSchema = z.object({
  orderId: z.string().uuid("Choose an order."),
  reason: z
    .string()
    .trim()
    .min(2, "Return reason is required.")
    .max(200, "Reason must be 200 characters or fewer."),
  refundAmount: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid refund amount.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Refund cannot be negative."),
  restockInventory: z.boolean(),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1),
      }),
    )
    .min(1, "Select at least one item to return."),
});

export interface OrderReturnItemRecord {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
}

export interface OrderReturnRecord {
  id: string;
  businessId: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  reason: string;
  status: ReturnStatus;
  refundAmount: number;
  restockInventory: boolean;
  stockRestocked: boolean;
  notes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  items: OrderReturnItemRecord[];
}

export const shippingOptionSchema = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1).max(60),
  cost: z.number().nonnegative(),
  eta: z.string().trim().min(1).max(60),
});
export type ShippingOptionRecord = z.infer<typeof shippingOptionSchema>;

export const storefrontSettingsSchema = z.object({
  storeSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must use lowercase letters, numbers, and hyphens.")
    .min(3, "Slug must be at least 3 characters.")
    .max(60, "Slug must be 60 characters or fewer."),
  storeName: z
    .string()
    .trim()
    .min(2, "Store name must be at least 2 characters.")
    .max(120, "Store name must be 120 characters or fewer."),
  tagline: z
    .string()
    .trim()
    .max(240, "Tagline must be 240 characters or fewer.")
    .transform((value) => value || null),
  isPublished: z.boolean(),
  supportEmail: z
    .string()
    .trim()
    .max(160, "Email must be 160 characters or fewer.")
    .transform((value) => value || null)
    .refine(
      (value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      "Enter a valid support email.",
    ),
  freeShippingThreshold: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : Number(value)))
    .refine(
      (value) => value === null || (Number.isFinite(value) && value >= 0),
      "Threshold must be a positive number.",
    ),
  shippingOptions: z.array(shippingOptionSchema).min(1, "Keep at least one shipping option."),
});

export const storefrontListingSchema = z.object({
  productId: z.string().uuid("Choose a valid product."),
  isListed: z.boolean(),
  isFeatured: z.boolean(),
  imageUrl: z
    .string()
    .trim()
    .max(500, "Image URL must be 500 characters or fewer.")
    .transform((value) => value || null),
  storeDescription: z
    .string()
    .trim()
    .max(1000, "Description must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export const storefrontCheckoutSchema = z.object({
  storeSlug: z.string().trim().min(3),
  idempotencyKey: z.string().trim().min(8, "Invalid checkout session."),
  customerName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Name is too long."),
  customerEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(160),
  customerPhone: z
    .string()
    .trim()
    .max(40)
    .transform((value) => value || null),
  shippingAddress: z
    .string()
    .trim()
    .min(5, "Enter a complete shipping address.")
    .max(300, "Address is too long."),
  shippingMethod: z.string().trim().min(1),
  shippingCost: z.number().nonnegative(),
  paymentMode: z.enum(["pay_now", "cash_on_delivery"]),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(1000),
      }),
    )
    .min(1, "Your cart is empty."),
});

export interface StorefrontSettingsRecord {
  businessId: string;
  storeSlug: string;
  storeName: string;
  tagline: string | null;
  isPublished: boolean;
  supportEmail: string | null;
  freeShippingThreshold: number | null;
  shippingOptions: ShippingOptionRecord[];
}

export interface StorefrontProductItem {
  productId: string;
  name: string;
  sku: string;
  category: string;
  sellingPrice: number;
  availableStock: number;
  isActive: boolean;
  isListed: boolean;
  isFeatured: boolean;
  imageUrl: string | null;
  storeDescription: string | null;
}

export const paymentGatewayProviderSchema = z.enum(["sandbox", "razorpay"]);
export type PaymentGatewayProvider = z.infer<typeof paymentGatewayProviderSchema>;

export const paymentTransactionStatusSchema = z.enum([
  "pending",
  "succeeded",
  "failed",
  "refunded",
  "partially_refunded",
]);
export type PaymentTransactionStatus = z.infer<typeof paymentTransactionStatusSchema>;

export const paymentGatewayConfigSchema = z.object({
  provider: paymentGatewayProviderSchema,
  isEnabled: z.boolean(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code (e.g. USD)."),
  sandboxMode: z.boolean(),
});

export interface PaymentGatewayConfigRecord {
  businessId: string;
  provider: PaymentGatewayProvider;
  isEnabled: boolean;
  currency: string;
  sandboxMode: boolean;
}

export interface PaymentTransactionRecord {
  id: string;
  businessId: string;
  transactionNumber: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  provider: PaymentGatewayProvider;
  providerReference: string | null;
  amount: number;
  refundedAmount: number;
  currency: string;
  status: PaymentTransactionStatus;
  failureReason: string | null;
  paidAt: string | null;
  failedAt: string | null;
  refundedAt: string | null;
  createdAt: string;
}

export interface PaymentWebhookEventRecord {
  id: string;
  provider: PaymentGatewayProvider;
  providerEventId: string;
  eventType: string;
  processedAt: string;
}
