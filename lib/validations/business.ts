import { z } from "zod";

export const businessTypes = [
  "retail",
  "restaurant",
  "services",
  "other",
] as const;

export const businessOnboardingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters.")
    .max(120, "Business name must be 120 characters or fewer."),
  businessType: z.enum(businessTypes, {
    error: "Choose a business type.",
  }),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer.")
    .transform((description) => description || null),
});

export type BusinessOnboardingField =
  | "name"
  | "businessType"
  | "description";

export type BusinessOnboardingResult = {
  success: boolean;
  message?: string;
  fieldErrors?: Partial<Record<BusinessOnboardingField, string>>;
};
