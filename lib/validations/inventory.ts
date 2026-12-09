import { z } from "zod";
import type { Database } from "@/types/database";

const quantitySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}$/, "Enter a whole number greater than zero.")
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(1, "Enter a quantity greater than zero.")
      .max(2_147_483_647, "Quantity is too large."),
  );

export const inventoryAdjustmentSchema = z.object({
  productId: z.uuid("Choose a product."),
  movementType: z.enum(["stock_received", "manual_adjustment"]),
  direction: z.enum(["increase", "decrease"]),
  quantity: quantitySchema,
  reason: z
    .string()
    .trim()
    .min(3, "Enter a reason with at least 3 characters.")
    .max(500, "Reason must be 500 characters or fewer."),
}).superRefine((input, context) => {
  if (input.movementType === "stock_received" && input.direction !== "increase") {
    context.addIssue({
      code: "custom",
      message: "Received stock must increase the available quantity.",
      path: ["direction"],
    });
  }
});

export const inventoryMovementTypeSchema = z.enum([
  "opening_balance",
  "stock_received",
  "manual_adjustment",
  "order_deduction",
  "order_restoration",
]);

export type InventoryProduct = Database["public"]["Tables"]["products"]["Row"];
export type InventoryMovement =
  Database["public"]["Tables"]["inventory_movements"]["Row"];
export type InventoryMovementType = z.infer<
  typeof inventoryMovementTypeSchema
>;
export type InventoryAdjustmentInput = z.output<
  typeof inventoryAdjustmentSchema
>;

export type InventoryActionResult =
  | { success: true; product: InventoryProduct }
  | { success: false; message: string };
