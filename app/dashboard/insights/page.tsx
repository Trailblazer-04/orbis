import { redirect } from "next/navigation";
import { BusinessInsights } from "@/components/insights/business-insights";
import { createClient } from "@/lib/supabase/server";

export default async function BusinessInsightsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    throw membershipError;
  }
  if (!membership) {
    redirect("/onboarding");
  }

  const { data: reports, error: reportsError } = await supabase
    .from("business_insight_reports")
    .select("*")
    .eq("business_id", membership.business_id)
    .order("created_at", { ascending: false })
    .limit(12);

  if (reportsError) {
    throw reportsError;
  }

  const latestReport = reports?.[0] ?? null;
  const reportIds = (reports ?? []).map((report) => report.id);
  const { data: insights, error: insightsError } =
    reportIds.length > 0
      ? await supabase
          .from("business_insights")
          .select("*")
          .eq("business_id", membership.business_id)
          .in("report_id", reportIds)
          .order("priority_rank", { ascending: true })
      : { data: [], error: null };

  if (insightsError) {
    throw insightsError;
  }

  const insightIds = (insights ?? []).map((insight) => insight.id);
  const { data: actions, error: actionsError } =
    insightIds.length > 0
      ? await supabase
          .from("business_insight_actions")
          .select("*")
          .eq("business_id", membership.business_id)
          .in("insight_id", insightIds)
          .order("created_at", { ascending: false })
      : { data: [], error: null };

  if (actionsError) {
    throw actionsError;
  }

  return (
    <BusinessInsights
      actions={actions ?? []}
      canGenerate={membership.role === "owner" || membership.role === "admin"}
      canReview={membership.role === "owner"}
      insights={insights ?? []}
      latestReport={latestReport}
      reports={reports ?? []}
    />
  );
}
