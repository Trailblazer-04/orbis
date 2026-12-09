import { redirect } from "next/navigation";
import { CampaignManagement } from "@/components/agency/campaign-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function CampaignsPage() {
  const context = await getActiveBusinessContext("campaigns");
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

  const [campaignsResult, tasksResult, clientsResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("campaigns")
        .select("*")
        .eq("business_id", context.businessId)
        .order("deadline", { ascending: true })
        .order("created_at", { ascending: false }),
      context.supabase
        .from("campaign_tasks")
        .select("id, campaign_id, status")
        .eq("business_id", context.businessId),
      context.supabase
        .from("customers")
        .select("id, name, company_name")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    campaignsResult.error?.message ??
    tasksResult.error?.message ??
    clientsResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <CampaignManagement
      campaigns={campaignsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      clients={(clientsResult.data ?? []).map((client) => ({
        id: client.id,
        label: client.company_name
          ? `${client.company_name} (${client.name})`
          : client.name,
      }))}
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
