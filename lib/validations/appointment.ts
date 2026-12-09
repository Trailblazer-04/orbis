import { z } from "zod";
import type { Database } from "@/types/database";

export type Appointment = Database["public"]["Tables"]["appointments"]["Row"];
export type AppointmentStatus =
  Database["public"]["Enums"]["appointment_status"];

const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

export const appointmentIdSchema = z.string().uuid("Invalid appointment.");

export const appointmentStatusSchema = z.enum([
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);

export const appointmentSchema = z.object({
  customerId: z.string().uuid("Choose a customer."),
  serviceId: z.string().uuid("Choose a service."),
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  scheduledDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date."),
  startTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}(?::\d{2})?$/, "Choose a valid start time."),
  amountPaid: amountSchema,
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export type AppointmentActionResult =
  | { success: true; appointment?: Appointment }
  | {
      success: false;
      message?: string;
      fieldErrors?: Partial<
        Record<
          | "customerId"
          | "serviceId"
          | "assignedTo"
          | "scheduledDate"
          | "startTime"
          | "amountPaid"
          | "notes",
          string
        >
      >;
    };

export const serviceOverviewMetricsSchema = z.object({
  totalServices: z.number().int().nonnegative(),
  activeServices: z.number().int().nonnegative(),
  totalAppointments: z.number().int().nonnegative(),
  upcomingAppointments: z.number().int().nonnegative(),
  pendingAppointments: z.number().int().nonnegative(),
  completedAppointments: z.number().int().nonnegative(),
  cancelledAppointments: z.number().int().nonnegative(),
  totalServiceRevenue: z.coerce.number().nonnegative(),
  totalCollectedRevenue: z.coerce.number().nonnegative(),
  currentMonthRevenue: z.coerce.number().nonnegative(),
  currentMonthCollectedRevenue: z.coerce.number().nonnegative(),
  currentMonthAppointments: z.number().int().nonnegative(),
  revenueTrend: z.array(
    z.object({
      month: z.string(),
      revenue: z.coerce.number().nonnegative(),
      orderCount: z.number().int().nonnegative(),
    }),
  ),
  upcomingSchedule: z.array(
    z.object({
      id: z.string().uuid(),
      appointmentNumber: z.string(),
      customerName: z.string(),
      serviceName: z.string(),
      durationMinutes: z.number().int().positive(),
      price: z.coerce.number().nonnegative(),
      scheduledDate: z.string(),
      startTime: z.string(),
      status: appointmentStatusSchema,
      staffName: z.string().nullable(),
    }),
  ),
  topServices: z.array(
    z.object({
      name: z.string(),
      bookingCount: z.number().int().nonnegative(),
      revenue: z.coerce.number().nonnegative(),
    }),
  ),
});

export type ServiceOverviewMetrics = z.infer<
  typeof serviceOverviewMetricsSchema
>;
