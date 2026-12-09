import { redirect } from "next/navigation";
import { BusinessSettings } from "@/components/settings/business-settings";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { isModuleAvailable, moduleRegistry } from "@/lib/modules/registry";

export default async function BusinessSettingsPage() {
  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    redirect("/login");
  }
  if (context.status === "no-business") {
    redirect("/onboarding");
  }
  if (context.status === "error") {
    throw context.error;
  }

  const [businessResult, memberCountResult] = await Promise.all([
    context.supabase
      .from("businesses")
      .select("id, name, description, industry_key, created_at")
      .eq("id", context.businessId)
      .single(),
    context.supabase
      .from("business_members")
      .select("user_id", { count: "exact", head: true })
      .eq("business_id", context.businessId),
  ]);

  if (businessResult.error) {
    throw businessResult.error;
  }
  if (memberCountResult.error) {
    throw memberCountResult.error;
  }

  const business = businessResult.data;
  const { data: industryTemplate, error: templateError } = await context.supabase
    .from("industry_templates")
    .select("name")
    .eq("industry_key", business.industry_key)
    .maybeSingle();

  if (templateError) {
    throw templateError;
  }

  const enabledModuleSet = new Set(context.enabledModuleKeys);
  const enabledModules = moduleRegistry
    .filter((module) => isModuleAvailable(module, enabledModuleSet))
    .map((module) => ({
      key: module.key,
      name: module.name,
      core: module.core,
    }));

  return (
    <BusinessSettings
      business={{
        id: business.id,
        name: business.name,
        description: business.description,
        industryName: industryTemplate?.name ?? business.industry_key,
        createdAt: business.created_at,
      }}
      enabledModules={enabledModules}
      memberCount={memberCountResult.count ?? 0}
      role={context.membership.role}
    />
  );
}
