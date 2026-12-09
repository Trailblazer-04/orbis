import { redirect } from "next/navigation";
import { ContentCalendar } from "@/components/agency/content-calendar";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function ContentCalendarPage() {
  const context = await getActiveBusinessContext("content-calendar");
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

  const [
    postsResult,
    clientsResult,
    campaignsResult,
    deliverablesResult,
    tasksResult,
    teamResult,
  ] = await Promise.all([
    context.supabase
      .from("content_posts")
      .select("*")
      .eq("business_id", context.businessId)
      .order("publish_date", { ascending: true })
      .order("publish_time", { ascending: true, nullsFirst: false }),
    context.supabase
      .from("customers")
      .select("id, name, company_name")
      .eq("business_id", context.businessId)
      .order("name", { ascending: true }),
    context.supabase
      .from("campaigns")
      .select("id, customer_id, campaign_number, name")
      .eq("business_id", context.businessId)
      .order("deadline", { ascending: true }),
    context.supabase
      .from("deliverables")
      .select("id, customer_id, campaign_id, title")
      .eq("business_id", context.businessId)
      .order("title", { ascending: true }),
    context.supabase
      .from("campaign_tasks")
      .select("id, campaign_id, title")
      .eq("business_id", context.businessId)
      .order("title", { ascending: true }),
    context.supabase.rpc("get_business_team_members", {
      p_business_id: context.businessId,
    }),
  ]);

  const loadError =
    postsResult.error?.message ??
    clientsResult.error?.message ??
    campaignsResult.error?.message ??
    deliverablesResult.error?.message ??
    tasksResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <ContentCalendar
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
      currentUserId={context.user.id}
      deliverables={deliverablesResult.data ?? []}
      loadError={loadError}
      posts={postsResult.data ?? []}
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
