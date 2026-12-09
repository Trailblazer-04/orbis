import { redirect } from "next/navigation";
import { CampaignAnalytics } from "@/components/agency/campaign-analytics";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function CampaignAnalyticsPage() {
  const context = await getActiveBusinessContext("campaign-analytics");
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

  const [metricsResult, campaignsResult] = await Promise.all([
    context.supabase
      .from("campaign_channel_metrics")
      .select("*")
      .eq("business_id", context.businessId)
      .order("metric_date", { ascending: false })
      .order("created_at", { ascending: false }),
    context.supabase
      .from("campaigns")
      .select("id, campaign_number, name, client_name, budget, spent, channels")
      .eq("business_id", context.businessId)
      .order("deadline", { ascending: true }),
  ]);

  const loadError =
    metricsResult.error?.message ?? campaignsResult.error?.message ?? null;

  return (
    <CampaignAnalytics
      campaigns={campaignsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      loadError={loadError}
      metrics={metricsResult.data ?? []}
    />
  );
}
