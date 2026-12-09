import { z } from "zod";
import type { Database } from "@/types/database";

const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

const orderItemsSchema = z
  .array(
    z.object({
      productId: z.uuid("Select a valid product."),
      quantity: z.number().int().min(1).max(2_147_483_647),
    }),
  )
  .min(1, "Add at least one product.")
  .max(50, "An order can contain up to 50 products.")
  .superRefine((items, context) => {
    const productIds = new Set<string>();
    for (const [index, item] of items.entries()) {
      if (productIds.has(item.productId)) {
        context.addIssue({
          code: "custom",
          message: "Each product can only be added once.",
          path: [index, "productId"],
        });
      }
      productIds.add(item.productId);
    }
  });

export const orderSchema = z.object({
  customerId: z.uuid("Choose a customer."),
  items: orderItemsSchema,
  discountAmount: moneySchema,
  amountPaid: moneySchema,
  orderDate: z.iso.date("Choose a valid order date."),
});

export const orderIdSchema = z.uuid("Invalid order.");

export const orderStatusSchema = z.enum([
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);

export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type OrderItem = Database["public"]["Tables"]["order_items"]["Row"];
export type OrderStatus = Database["public"]["Enums"]["order_status"];
export type PaymentStatus = Database["public"]["Enums"]["payment_status"];
export type OrderInput = z.output<typeof orderSchema>;

export type OrderActionResult =
  | { success: true; order: Order }
  | {
      success: false;
      message: string;
      fieldErrors?: Partial<
        Record<
          "customerId" | "items" | "discountAmount" | "amountPaid" | "orderDate",
          string
        >
      >;
    };
