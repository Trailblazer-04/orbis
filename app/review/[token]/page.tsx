import Link from "next/link";
import { z } from "zod";
import { ClientReviewPortal } from "@/components/agency/client-review-portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { reviewTokenSchema } from "@/lib/validations/agency";

const clientReviewPayloadSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  businessName: z.string(),
  clientName: z.string(),
  campaignName: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  deliverableType: z.string(),
  dueDate: z.string().nullable(),
  status: z.enum([
    "draft",
    "in_progress",
    "ready_for_review",
    "changes_requested",
    "approved",
    "completed",
  ]),
  currentVersion: z.number().int().nonnegative(),
  versions: z.array(
    z.object({
      id: z.string().uuid(),
      versionNumber: z.number().int().positive(),
      notes: z.string().nullable(),
      filePath: z.string().nullable(),
      fileName: z.string().nullable(),
      fileMimeType: z.string().nullable(),
      externalUrl: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  reviews: z.array(
    z.object({
      id: z.string().uuid(),
      versionNumber: z.number().int().positive(),
      reviewerName: z.string(),
      reviewerRole: z.enum(["client", "agency"]),
      decision: z.enum(["comment", "changes_requested", "approved"]),
      comment: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});

export default async function ClientReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const parsedToken = reviewTokenSchema.safeParse(token);
  const supabase = await createClient();

  const { data } = parsedToken.success
    ? await supabase.rpc("get_deliverable_client_review", {
        p_review_token: parsedToken.data,
      })
    : { data: null };

  const parsedPayload = clientReviewPayloadSchema.safeParse(data);

  if (!parsedPayload.success) {
    return (
      <main className="dashboard-shell">
        <header className="dashboard-header">
          <Link className="brand" href="/">
            <span className="brand-mark" aria-hidden="true">
              ◉
            </span>
            Orbis
          </Link>
        </header>
        <section className="onboarding-content">
          <p className="onboarding-eyebrow">CLIENT REVIEW</p>
          <h1>Review link not found.</h1>
          <p className="onboarding-intro">
            This deliverable review link is invalid or no longer available.
          </p>
        </section>
      </main>
    );
  }

  const deliverable = parsedPayload.data;
  const filePaths = Array.from(
    new Set(
      deliverable.versions
        .map((version) => version.filePath)
        .filter((path): path is string => Boolean(path)),
    ),
  );

  const signedUrlByPath: Record<string, string> = {};
  if (filePaths.length > 0 && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const adminClient = createAdminClient();
      const { data: signedUrls } = await adminClient.storage
        .from("deliverable-assets")
        .createSignedUrls(filePaths, 3600);

      for (const entry of signedUrls ?? []) {
        if (entry.path && entry.signedUrl) {
          signedUrlByPath[entry.path] = entry.signedUrl;
        }
      }
    } catch {
      // Signed URLs unavailable if admin client is not configured
    }
  }

  return (
    <ClientReviewPortal
      deliverable={deliverable}
      reviewToken={token}
      signedUrlByPath={signedUrlByPath}
    />
  );
}
