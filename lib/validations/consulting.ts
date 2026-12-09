import { z } from "zod";
import type { Database } from "@/types/database";

export type Engagement = Database["public"]["Tables"]["engagements"]["Row"];
export type EngagementStatus =
  Database["public"]["Enums"]["engagement_status"];
export type EngagementTask =
  Database["public"]["Tables"]["engagement_tasks"]["Row"];
export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type TaskPriority = Database["public"]["Enums"]["task_priority"];

const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

export const engagementIdSchema = z.string().uuid("Invalid engagement.");
export const taskIdSchema = z.string().uuid("Invalid task.");

export const engagementStatusSchema = z.enum([
  "upcoming",
  "active",
  "on_hold",
  "completed",
  "cancelled",
]);

export const taskStatusSchema = z.enum([
  "todo",
  "in_progress",
  "review",
  "done",
]);

export const taskPrioritySchema = z.enum(["low", "medium", "high"]);

export const engagementSchema = z
  .object({
    customerId: z.string().uuid("Choose a client."),
    title: z
      .string()
      .trim()
      .min(2, "Engagement title must be at least 2 characters.")
      .max(140, "Engagement title must be 140 characters or fewer."),
    objective: z
      .string()
      .trim()
      .max(500, "Objective must be 500 characters or fewer.")
      .transform((value) => value || null),
    description: z
      .string()
      .trim()
      .max(2000, "Description must be 2000 characters or fewer.")
      .transform((value) => value || null),
    leadId: z
      .string()
      .trim()
      .transform((value) => value || null)
      .pipe(z.string().uuid("Choose a valid team member.").nullable()),
    startDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid start date."),
    deadline: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid deadline."),
    status: engagementStatusSchema,
    feeAmount: moneySchema,
    amountPaid: moneySchema,
    invoiceNumber: z
      .string()
      .trim()
      .max(64, "Invoice number must be 64 characters or fewer.")
      .transform((value) => value || null),
  })
  .refine((data) => data.deadline >= data.startDate, {
    message: "Deadline must be on or after the start date.",
    path: ["deadline"],
  })
  .refine((data) => data.amountPaid <= data.feeAmount, {
    message: "Amount paid cannot exceed the engagement fee.",
    path: ["amountPaid"],
  });

export const engagementTaskSchema = z.object({
  engagementId: z.string().uuid("Choose an engagement."),
  title: z
    .string()
    .trim()
    .min(2, "Task title must be at least 2 characters.")
    .max(160, "Task title must be 160 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be 1000 characters or fewer.")
    .transform((value) => value || null),
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  priority: taskPrioritySchema,
  status: taskStatusSchema,
  dueDate: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid due date.")
        .nullable(),
    ),
});

export type EngagementActionResult =
  | { success: true; engagement?: Engagement }
  | {
      success: false;
      message?: string;
      fieldErrors?: Partial<
        Record<
          | "customerId"
          | "title"
          | "objective"
          | "description"
          | "leadId"
          | "startDate"
          | "deadline"
          | "status"
          | "feeAmount"
          | "amountPaid"
          | "invoiceNumber",
          string
        >
      >;
    };

export type TaskActionResult =
  | { success: true; task?: EngagementTask }
  | {
      success: false;
      message?: string;
      fieldErrors?: Partial<
        Record<
          | "engagementId"
          | "title"
          | "description"
          | "assignedTo"
          | "priority"
          | "status"
          | "dueDate",
          string
        >
      >;
    };

export const consultingOverviewMetricsSchema = z.object({
  totalEngagements: z.number().int().nonnegative(),
  activeEngagements: z.number().int().nonnegative(),
  upcomingEngagements: z.number().int().nonnegative(),
  delayedEngagements: z.number().int().nonnegative(),
  completedEngagements: z.number().int().nonnegative(),
  openTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  totalContractedRevenue: z.coerce.number().nonnegative(),
  totalCollectedRevenue: z.coerce.number().nonnegative(),
  outstandingReceivables: z.coerce.number().nonnegative(),
  revenueTrend: z.array(
    z.object({
      month: z.string(),
      revenue: z.coerce.number().nonnegative(),
      orderCount: z.number().int().nonnegative(),
    }),
  ),
  upcomingDeadlines: z.array(
    z.object({
      id: z.string().uuid(),
      engagementNumber: z.string(),
      title: z.string(),
      clientName: z.string(),
      deadline: z.string(),
      status: engagementStatusSchema,
      leadName: z.string().nullable(),
      totalTasks: z.number().int().nonnegative(),
      doneTasks: z.number().int().nonnegative(),
    }),
  ),
  teamWorkload: z.array(
    z.object({
      name: z.string(),
      openTasks: z.number().int().nonnegative(),
      doneTasks: z.number().int().nonnegative(),
    }),
  ),
});

export type ConsultingOverviewMetrics = z.infer<
  typeof consultingOverviewMetricsSchema
>;


export type TimeEntry = Database["public"]["Tables"]["time_entries"]["Row"];
export type TaskComment = Database["public"]["Tables"]["task_comments"]["Row"];
export type EngagementInvoice =
  Database["public"]["Tables"]["engagement_invoices"]["Row"];

export const timeEntryIdSchema = z.string().uuid("Invalid time entry.");
export const invoiceIdSchema = z.string().uuid("Invalid invoice.");

export const startTimerSchema = z.object({
  engagementId: z.string().uuid("Choose an engagement."),
  taskId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid task.").nullable()),
  description: z
    .string()
    .trim()
    .min(2, "Describe the work you are starting (at least 2 characters).")
    .max(500, "Description must be 500 characters or fewer."),
  isBillable: z.boolean(),
});

export const manualTimeSchema = startTimerSchema.extend({
  entryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date."),
  hours: z
    .string()
    .trim()
    .regex(/^\d{1,3}(?:\.\d{1,2})?$/, "Enter valid hours (e.g. 1.5).")
    .transform(Number)
    .refine(
      (value) => Number.isFinite(value) && value >= 0.05 && value <= 24,
      "Hours must be between 0.05 and 24.",
    ),
});

export const taskCommentSchema = z.object({
  taskId: z.string().uuid("Invalid task."),
  body: z
    .string()
    .trim()
    .min(1, "Enter a progress note.")
    .max(1000, "Progress note must be 1000 characters or fewer."),
});

export const engagementInvoiceSchema = z
  .object({
    engagementId: z.string().uuid("Choose an engagement."),
    invoiceNumber: z
      .string()
      .trim()
      .min(2, "Invoice number must be at least 2 characters.")
      .max(64, "Invoice number must be 64 characters or fewer."),
    title: z
      .string()
      .trim()
      .min(2, "Invoice title must be at least 2 characters.")
      .max(140, "Invoice title must be 140 characters or fewer."),
    amount: moneySchema.refine((value) => value > 0, "Amount must be greater than zero."),
    amountPaid: moneySchema,
    issueDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid issue date."),
    dueDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid due date."),
    notes: z
      .string()
      .trim()
      .max(500, "Notes must be 500 characters or fewer.")
      .transform((value) => value || null),
  })
  .refine((data) => data.dueDate >= data.issueDate, {
    message: "Due date must be on or after the issue date.",
    path: ["dueDate"],
  })
  .refine((data) => data.amountPaid <= data.amount, {
    message: "Amount paid cannot exceed the invoice amount.",
    path: ["amountPaid"],
  });
