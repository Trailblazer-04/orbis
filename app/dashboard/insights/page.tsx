import { redirect } from "next/navigation";
import { BusinessInsights } from "@/components/insights/business-insights";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function BusinessInsightsPage() {
  const context = await getActiveBusinessContext("insights");
  if (context.status === "unauthenticated") {
    redirect("/login");
  }
  if (context.status === "no-business") {
    redirect("/onboarding");
  }
  if (context.status === "module-disabled") {
    redirect("/dashboard");
  }
  if (context.status === "error") {
    throw context.error;
  }

  const { data: reports, error: reportsError } = await context.supabase
    .from("business_insight_reports")
    .select("*")
    .eq("business_id", context.businessId)
    .order("created_at", { ascending: false })
    .limit(12);

  if (reportsError) {
    throw reportsError;
  }

  const latestReport = reports?.[0] ?? null;
  const reportIds = (reports ?? []).map((report) => report.id);
  const { data: insights, error: insightsError } =
    reportIds.length > 0
      ? await context.supabase
          .from("business_insights")
          .select("*")
          .eq("business_id", context.businessId)
          .in("report_id", reportIds)
          .order("priority_rank", { ascending: true })
      : { data: [], error: null };

  if (insightsError) {
    throw insightsError;
  }

  const insightIds = (insights ?? []).map((insight) => insight.id);
  const { data: actions, error: actionsError } =
    insightIds.length > 0
      ? await context.supabase
          .from("business_insight_actions")
          .select("*")
          .eq("business_id", context.businessId)
          .in("insight_id", insightIds)
          .order("created_at", { ascending: false })
      : { data: [], error: null };

  if (actionsError) {
    throw actionsError;
  }

  return (
    <BusinessInsights
      actions={actions ?? []}
      canGenerate={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      canReview={context.membership.role === "owner"}
      insights={insights ?? []}
      latestReport={latestReport}
      reports={reports ?? []}
    />
  );
}
