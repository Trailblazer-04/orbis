import { z } from "zod";
import type { Database } from "@/types/database";

export type Service = Database["public"]["Tables"]["services"]["Row"];

const priceSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid price with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Price must be between 0 and 9,999,999,999.99.",
  );

const durationSchema = z
  .string()
  .trim()
  .regex(/^\d{1,4}$/, "Enter duration in whole minutes.")
  .transform(Number)
  .refine(
    (value) => Number.isInteger(value) && value >= 5 && value <= 1440,
    "Duration must be between 5 and 1440 minutes.",
  );

export const serviceIdSchema = z.string().uuid("Invalid service.");

export const serviceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Service name must be at least 2 characters.")
    .max(120, "Service name must be 120 characters or fewer."),
  category: z
    .string()
    .trim()
    .min(1, "Enter a category.")
    .max(60, "Category must be 60 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be 1000 characters or fewer.")
    .transform((value) => value || null),
  price: priceSchema,
  durationMinutes: durationSchema,
  isActive: z.boolean(),
});

export type ServiceInput = z.infer<typeof serviceSchema>;

export type ServiceActionResult =
  | { success: true; service?: Service }
  | {
      success: false;
      message?: string;
      fieldErrors?: Partial<
        Record<
          "name" | "category" | "description" | "price" | "durationMinutes",
          string
        >
      >;
    };
