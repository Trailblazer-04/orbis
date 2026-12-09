import { z } from "zod";
import type { Database } from "@/types/database";

export type BillOfMaterials =
  Database["public"]["Tables"]["bill_of_materials"]["Row"];
export type BomItem = Database["public"]["Tables"]["bom_items"]["Row"];
export type ProductionOrder =
  Database["public"]["Tables"]["production_orders"]["Row"];
export type ProductionOrderMaterial =
  Database["public"]["Tables"]["production_order_materials"]["Row"];
export type ProductionStatus =
  Database["public"]["Enums"]["production_status"];

export const bomSchema = z.object({
  productId: z.string().uuid("Choose a finished product."),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
  items: z
    .array(
      z.object({
        materialId: z.string().uuid("Choose a raw material."),
        quantityPerUnit: z.number().int().min(1, "Quantity must be at least 1."),
        unitLabel: z
          .string()
          .trim()
          .min(1, "Enter a unit label.")
          .max(24, "Unit label must be 24 characters or fewer."),
      }),
    )
    .min(1, "Add at least one raw material to the BOM.")
    .max(50, "A BOM can have at most 50 materials."),
});

export const productionOrderIdSchema = z.string().uuid("Invalid production order.");

export const productionOrderSchema = z.object({
  productId: z.string().uuid("Choose a product to manufacture."),
  quantityToProduce: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Enter a valid quantity.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 1_000_000,
      "Quantity must be between 1 and 1,000,000.",
    ),
  deadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid deadline."),
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export const productionStatusSchema = z.enum([
  "planned",
  "in_progress",
  "completed",
  "cancelled",
]);

export const manufacturingOverviewMetricsSchema = z.object({
  totalProducts: z.number().int().nonnegative(),
  rawMaterialCount: z.number().int().nonnegative(),
  finishedGoodCount: z.number().int().nonnegative(),
  plannedOrders: z.number().int().nonnegative(),
  activeOrders: z.number().int().nonnegative(),
  completedOrders: z.number().int().nonnegative(),
  overdueOrders: z.number().int().nonnegative(),
  totalUnitsProduced: z.number().int().nonnegative(),
  materialShortages: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      sku: z.string(),
      availableStock: z.number().int().nonnegative(),
      lowStockThreshold: z.number().int().nonnegative(),
    }),
  ),
  activeProductionList: z.array(
    z.object({
      id: z.string().uuid(),
      orderNumber: z.string(),
      productName: z.string(),
      quantityToProduce: z.number().int().positive(),
      deadline: z.string(),
      status: productionStatusSchema,
    }),
  ),
});

export type ManufacturingOverviewMetrics = z.infer<
  typeof manufacturingOverviewMetricsSchema
>;
