import { z } from "zod";
import type { Database } from "@/types/database";

const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, "Email must be 254 characters or fewer.")
  .transform((value) => (value ? value : null))
  .pipe(z.email("Enter a valid email address.").nullable());

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(30, "Phone number must be 30 characters or fewer.")
  .transform((value) => (value ? value : null))
  .pipe(
    z
      .string()
      .refine(
        (value) => value === null || /^[+0-9().\-\s]{7,30}$/.test(value),
        "Enter a valid phone number.",
      )
      .refine(
        (value) =>
          value === null || (value.match(/[0-9]/g)?.length ?? 0) >= 7,
        "Phone number must contain at least 7 digits.",
      ),
  );

export const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(120, "Name must be 120 characters or fewer."),
  email: optionalEmailSchema,
  phone: optionalPhoneSchema,
  company_name: z
    .string()
    .trim()
    .max(120, "Company name must be 120 characters or fewer.")
    .optional()
    .transform((value) => (value ? value : null)),
  website: z
    .string()
    .trim()
    .max(254, "Website must be 254 characters or fewer.")
    .optional()
    .transform((value) => (value ? value : null)),
  account_status: z
    .enum(["lead", "active", "paused", "archived"])
    .optional()
    .default("active"),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .optional()
    .transform((value) => (value ? value : null)),
});

export const customerIdSchema = z.uuid("Invalid customer.");

export type CustomerInput = z.output<typeof customerSchema>;
export type Customer = Database["public"]["Tables"]["customers"]["Row"];

export type CustomerFieldErrors = Partial<
  Record<"name" | "email" | "phone", string>
>;

export type CustomerActionResult =
  | { success: true; customer?: Customer }
  | {
      success: false;
      message?: string;
      fieldErrors?: CustomerFieldErrors;
    };
