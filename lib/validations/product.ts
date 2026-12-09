import { z } from "zod";
import type { Database } from "@/types/database";

const priceSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid price with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value <= 9_999_999_999.99,
    "Price is too large.",
  );

const stockSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}$/, "Enter a whole number.")
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(0, "Stock cannot be negative.")
      .max(2_147_483_647, "Stock value is too large."),
  );

export const productSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Product name must be at least 2 characters.")
    .max(120, "Product name must be 120 characters or fewer."),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "SKU is required.")
    .max(64, "SKU must be 64 characters or fewer.")
    .regex(
      /^[A-Z0-9][A-Z0-9._/-]*$/,
      "Use letters, numbers, periods, underscores, slashes, or hyphens in the SKU.",
    ),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be 1,000 characters or fewer.")
    .transform((value) => value || null),
  category: z
    .string()
    .trim()
    .min(1, "Choose or enter a category.")
    .max(60, "Category must be 60 characters or fewer."),
  sellingPrice: priceSchema,
  costPrice: priceSchema,
  availableStock: stockSchema,
  lowStockThreshold: stockSchema,
  isActive: z.boolean(),
  itemType: z
    .enum(["finished_good", "raw_material", "component"])
    .optional()
    .default("finished_good"),
});

export const productIdSchema = z.uuid("Invalid product.");

export type Product = Database["public"]["Tables"]["products"]["Row"];
export type ProductInput = z.output<typeof productSchema>;
export type ProductFieldErrors = Partial<
  Record<
    | "name"
    | "sku"
    | "description"
    | "category"
    | "sellingPrice"
    | "costPrice"
    | "availableStock"
    | "lowStockThreshold",
    string
  >
>;

export type ProductActionResult =
  | { success: true; product?: Product }
  | {
      success: false;
      message?: string;
      fieldErrors?: ProductFieldErrors;
    };
