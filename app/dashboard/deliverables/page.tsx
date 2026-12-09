import { redirect } from "next/navigation";
import { DeliverableManagement } from "@/components/agency/deliverable-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function DeliverablesPage() {
  const context = await getActiveBusinessContext("deliverables");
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
    deliverablesResult,
    versionsResult,
    reviewsResult,
    clientsResult,
    campaignsResult,
    tasksResult,
    teamResult,
  ] = await Promise.all([
    context.supabase
      .from("deliverables")
      .select("*")
      .eq("business_id", context.businessId)
      .order("updated_at", { ascending: false }),
    context.supabase
      .from("deliverable_versions")
      .select("*")
      .eq("business_id", context.businessId)
      .order("version_number", { ascending: false }),
    context.supabase
      .from("deliverable_reviews")
      .select("*")
      .eq("business_id", context.businessId)
      .order("created_at", { ascending: false }),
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
      .from("campaign_tasks")
      .select("id, campaign_id, title, status")
      .eq("business_id", context.businessId)
      .order("title", { ascending: true }),
    context.supabase.rpc("get_business_team_members", {
      p_business_id: context.businessId,
    }),
  ]);

  const versions = versionsResult.data ?? [];
  const filePaths = Array.from(
    new Set(
      versions
        .map((version) => version.file_path)
        .filter((path): path is string => Boolean(path)),
    ),
  );

  const signedUrlByPath: Record<string, string> = {};
  if (filePaths.length > 0) {
    const { data: signedUrls } = await context.supabase.storage
      .from("deliverable-assets")
      .createSignedUrls(filePaths, 3600);

    for (const entry of signedUrls ?? []) {
      if (entry.path && entry.signedUrl) {
        signedUrlByPath[entry.path] = entry.signedUrl;
      }
    }
  }

  const loadError =
    deliverablesResult.error?.message ??
    versionsResult.error?.message ??
    reviewsResult.error?.message ??
    clientsResult.error?.message ??
    campaignsResult.error?.message ??
    tasksResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <DeliverableManagement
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
      reviews={reviewsResult.data ?? []}
      signedUrlByPath={signedUrlByPath}
      staff={(teamResult.data ?? []).map((member) => ({
        userId: member.user_id,
        name:
          member.full_name?.trim() ||
          member.email?.split("@")[0] ||
          "Team member",
      }))}
      tasks={tasksResult.data ?? []}
      versions={versions}
    />
  );
}
