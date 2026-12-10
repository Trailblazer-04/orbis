import { z } from "zod";

export const businessOnboardingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters.")
    .max(120, "Business name must be 120 characters or fewer."),
  industryKey: z
    .string()
    .trim()
    .min(1, "Choose an industry.")
    .max(64, "Choose a valid industry.")
    .regex(/^[a-z][a-z0-9_]*$/, "Choose a valid industry."),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer.")
    .transform((description) => description || null),
});

export type BusinessOnboardingField =
  | "name"
  | "industryKey"
  | "description";

export type BusinessOnboardingResult = {
  success: boolean;
  businessId?: string;
  message?: string;
  fieldErrors?: Partial<Record<BusinessOnboardingField, string>>;
};

export const businessSettingsSchema = z.object({
  name: businessOnboardingSchema.shape.name,
  description: businessOnboardingSchema.shape.description,
});

export type BusinessSettingsField = "name" | "description";

export type BusinessSettingsResult =
  | {
      success: true;
      message: string;
      business: {
        name: string;
        description: string | null;
      };
    }
  | {
      success: false;
      message?: string;
      fieldErrors?: Partial<Record<BusinessSettingsField, string>>;
    };
