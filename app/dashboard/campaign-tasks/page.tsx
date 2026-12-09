import { redirect } from "next/navigation";
import { CampaignTaskManagement } from "@/components/agency/campaign-task-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function CampaignTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ campaign?: string }>;
}) {
  const { campaign: initialCampaignId } = await searchParams;
  const context = await getActiveBusinessContext("campaign-tasks");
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

  const [tasksResult, campaignsResult, teamResult] = await Promise.all([
    context.supabase
      .from("campaign_tasks")
      .select("*")
      .eq("business_id", context.businessId)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    context.supabase
      .from("campaigns")
      .select("id, campaign_number, name, client_name, status")
      .eq("business_id", context.businessId)
      .order("deadline", { ascending: true }),
    context.supabase.rpc("get_business_team_members", {
      p_business_id: context.businessId,
    }),
  ]);

  const loadError =
    tasksResult.error?.message ??
    campaignsResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <CampaignTaskManagement
      campaigns={campaignsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      currentUserId={context.user.id}
      initialCampaignId={initialCampaignId ?? ""}
      loadError={loadError}
      staff={(teamResult.data ?? []).map((member) => ({
        userId: member.user_id,
        name:
          member.full_name?.trim() ||
          member.email?.split("@")[0] ||
          "Team member",
      }))}
      tasks={tasksResult.data ?? []}
    />
  );
}
