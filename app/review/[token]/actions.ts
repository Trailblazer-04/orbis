"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { clientReviewDecisionSchema } from "@/lib/validations/agency";

export async function submitClientReviewDecisionAction(
  reviewToken: string,
  formData: FormData,
): Promise<{ success: boolean; message: string }> {
  const parsed = clientReviewDecisionSchema.safeParse({
    reviewToken,
    reviewerName: formData.get("reviewerName"),
    reviewerEmail: formData.get("reviewerEmail") ?? "",
    decision: formData.get("decision"),
    comment: formData.get("comment") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid review details.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_client_deliverable_decision", {
    p_review_token: parsed.data.reviewToken,
    p_reviewer_name: parsed.data.reviewerName,
    p_reviewer_email: parsed.data.reviewerEmail,
    p_decision: parsed.data.decision,
    p_comment: parsed.data.comment,
  });

  if (error) {
    return {
      success: false,
      message: error.message,
    };
  }

  revalidatePath(`/review/${parsed.data.reviewToken}`);
  revalidatePath("/dashboard/deliverables");
  revalidatePath("/dashboard/campaign-tasks");

  return {
    success: true,
    message:
      parsed.data.decision === "approved"
        ? "Thank you! This deliverable has been approved."
        : parsed.data.decision === "changes_requested"
          ? "Your revision request has been sent to the agency."
          : "Your comment has been added.",
  };
}
