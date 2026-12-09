import { z } from "zod";
import type { Database } from "@/types/database";

export type Campaign = Database["public"]["Tables"]["campaigns"]["Row"];
export type CampaignStatus = Database["public"]["Enums"]["campaign_status"];
export type CampaignTask =
  Database["public"]["Tables"]["campaign_tasks"]["Row"];

export const AGENCY_CHANNELS = [
  "Social Media",
  "Paid Search",
  "Paid Social",
  "Content & SEO",
  "Branding & Design",
  "Email Marketing",
  "Video & Creative",
  "PR & Events",
] as const;

const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

export const campaignIdSchema = z.string().uuid("Invalid campaign.");
export const campaignTaskIdSchema = z.string().uuid("Invalid campaign task.");

export const campaignStatusSchema = z.enum([
  "planning",
  "active",
  "paused",
  "completed",
  "cancelled",
]);

export const campaignSchema = z
  .object({
    customerId: z.string().uuid("Choose an agency client."),
    name: z
      .string()
      .trim()
      .min(2, "Campaign name must be at least 2 characters.")
      .max(140, "Campaign name must be 140 characters or fewer."),
    objective: z
      .string()
      .trim()
      .max(500, "Objective must be 500 characters or fewer.")
      .transform((value) => value || null),
    channels: z.array(z.string().trim().min(1).max(60)).max(12),
    budget: moneySchema,
    spent: moneySchema,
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
    status: campaignStatusSchema,
    notes: z
      .string()
      .trim()
      .max(1000, "Notes must be 1000 characters or fewer.")
      .transform((value) => value || null),
  })
  .refine((data) => data.deadline >= data.startDate, {
    message: "Deadline must be on or after the start date.",
    path: ["deadline"],
  })
  .refine((data) => data.spent <= data.budget, {
    message: "Amount spent cannot exceed the campaign budget.",
    path: ["spent"],
  });

export const campaignTaskSchema = z.object({
  campaignId: z.string().uuid("Choose a campaign."),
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
  channel: z
    .string()
    .trim()
    .max(60, "Channel must be 60 characters or fewer.")
    .transform((value) => value || null),
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  priority: z.enum(["low", "medium", "high"]),
  status: z.enum(["todo", "in_progress", "review", "done"]),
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

export const agencyOverviewMetricsSchema = z.object({
  totalClients: z.number().int().nonnegative(),
  activeClients: z.number().int().nonnegative(),
  totalCampaigns: z.number().int().nonnegative(),
  ongoingCampaigns: z.number().int().nonnegative(),
  planningCampaigns: z.number().int().nonnegative(),
  completedCampaigns: z.number().int().nonnegative(),
  delayedCampaigns: z.number().int().nonnegative(),
  totalBudget: z.coerce.number().nonnegative(),
  totalSpent: z.coerce.number().nonnegative(),
  pendingTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  upcomingDeadlines: z.array(
    z.object({
      id: z.string().uuid(),
      campaignNumber: z.string(),
      name: z.string(),
      clientName: z.string(),
      deadline: z.string(),
      status: campaignStatusSchema,
      budget: z.coerce.number().nonnegative(),
      spent: z.coerce.number().nonnegative(),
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

export type AgencyOverviewMetrics = z.infer<typeof agencyOverviewMetricsSchema>;


export type Deliverable = Database["public"]["Tables"]["deliverables"]["Row"];
export type DeliverableVersion =
  Database["public"]["Tables"]["deliverable_versions"]["Row"];
export type DeliverableReview =
  Database["public"]["Tables"]["deliverable_reviews"]["Row"];
export type DeliverableStatus =
  Database["public"]["Enums"]["deliverable_status"];
export type DeliverableType = Database["public"]["Enums"]["deliverable_type"];

export const deliverableIdSchema = z.string().uuid("Invalid deliverable.");
export const reviewTokenSchema = z.string().uuid("Invalid review link.");

export const deliverableTypeSchema = z.enum([
  "design",
  "social_creative",
  "video",
  "copy_content",
  "presentation",
  "other",
]);

export const deliverableStatusSchema = z.enum([
  "draft",
  "in_progress",
  "ready_for_review",
  "changes_requested",
  "approved",
  "completed",
]);

export const deliverableSchema = z.object({
  customerId: z.string().uuid("Choose an agency client."),
  campaignId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid campaign.").nullable()),
  taskId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid task.").nullable()),
  title: z
    .string()
    .trim()
    .min(2, "Deliverable title must be at least 2 characters.")
    .max(160, "Deliverable title must be 160 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(2000, "Description must be 2000 characters or fewer.")
    .transform((value) => value || null),
  deliverableType: deliverableTypeSchema,
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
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
  status: deliverableStatusSchema,
});

export const deliverableVersionSchema = z
  .object({
    deliverableId: z.string().uuid("Invalid deliverable."),
    notes: z
      .string()
      .trim()
      .max(1000, "Revision notes must be 1000 characters or fewer.")
      .transform((value) => value || null),
    externalUrl: z
      .string()
      .trim()
      .max(1000, "Link must be 1000 characters or fewer.")
      .transform((value) => value || null)
      .pipe(z.string().url("Enter a valid URL (https://...).").nullable()),
    submitForReview: z.boolean(),
  });

export const clientReviewDecisionSchema = z
  .object({
    reviewToken: reviewTokenSchema,
    reviewerName: z
      .string()
      .trim()
      .min(1, "Enter your name.")
      .max(120, "Name must be 120 characters or fewer."),
    reviewerEmail: z
      .string()
      .trim()
      .max(254, "Email must be 254 characters or fewer.")
      .transform((value) => value || null)
      .pipe(z.email("Enter a valid email address.").nullable()),
    decision: z.enum(["comment", "changes_requested", "approved"]),
    comment: z
      .string()
      .trim()
      .max(2000, "Comment must be 2000 characters or fewer.")
      .transform((value) => value || null),
  })
  .refine(
    (data) => data.decision !== "changes_requested" || Boolean(data.comment),
    {
      message: "Please describe the changes requested.",
      path: ["comment"],
    },
  );


export type ContentPost = Database["public"]["Tables"]["content_posts"]["Row"];
export type ContentStatus = Database["public"]["Enums"]["content_status"];
export type CampaignChannelMetric =
  Database["public"]["Tables"]["campaign_channel_metrics"]["Row"];

export const contentPostIdSchema = z.string().uuid("Invalid content post.");
export const campaignMetricIdSchema = z.string().uuid("Invalid metric entry.");

export const contentStatusSchema = z.enum([
  "planned",
  "in_progress",
  "ready_for_review",
  "approved",
  "scheduled",
  "published",
]);

export const contentPostSchema = z.object({
  customerId: z.string().uuid("Choose an agency client."),
  campaignId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid campaign.").nullable()),
  deliverableId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid deliverable.").nullable()),
  taskId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid task.").nullable()),
  title: z
    .string()
    .trim()
    .min(2, "Post title must be at least 2 characters.")
    .max(160, "Post title must be 160 characters or fewer."),
  caption: z
    .string()
    .trim()
    .max(2000, "Caption must be 2000 characters or fewer.")
    .transform((value) => value || null),
  channel: z
    .string()
    .trim()
    .min(1, "Choose a marketing channel.")
    .max(60, "Channel must be 60 characters or fewer."),
  publishDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid publish date."),
  publishTime: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(
      z
        .string()
        .regex(/^\d{2}:\d{2}(?::\d{2})?$/, "Choose a valid publish time.")
        .nullable(),
    ),
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  status: contentStatusSchema,
});

const nonNegIntSchema = z
  .string()
  .trim()
  .regex(/^\d{1,12}$/, "Enter a valid whole number.")
  .transform(Number);

export const campaignMetricSchema = z.object({
  campaignId: z.string().uuid("Choose a campaign."),
  channel: z
    .string()
    .trim()
    .min(1, "Choose a marketing channel.")
    .max(60, "Channel must be 60 characters or fewer."),
  metricDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date."),
  impressions: nonNegIntSchema,
  reach: nonNegIntSchema,
  engagement: nonNegIntSchema,
  clicks: nonNegIntSchema,
  conversions: nonNegIntSchema,
  spend: moneySchema,
  attributedRevenue: moneySchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer.")
    .transform((value) => value || null),
});
