import { redirect } from "next/navigation";
import { ModuleManager } from "@/components/dashboard/module-manager";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { moduleRegistry } from "@/lib/modules/registry";

export default async function ModulesPage() {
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

  const { data: business, error: businessError } = await context.supabase
    .from("businesses")
    .select("industry_key")
    .eq("id", context.businessId)
    .single();

  if (businessError) {
    throw businessError;
  }

  const [templateResult, catalogResult] = await Promise.all([
    context.supabase
      .from("industry_template_modules")
      .select("module_key, enabled_by_default")
      .eq("industry_key", business.industry_key)
      .eq("is_available", true),
    context.supabase
      .from("module_catalog")
      .select("module_key")
      .eq("is_active", true),
  ]);

  if (templateResult.error) {
    throw templateResult.error;
  }
  if (catalogResult.error) {
    throw catalogResult.error;
  }

  const activeCatalogKeys = new Set(
    (catalogResult.data ?? []).map((module) => module.module_key),
  );
  const availableKeys = new Set(
    (templateResult.data ?? [])
      .map((module) => module.module_key)
      .filter((moduleKey) => activeCatalogKeys.has(moduleKey)),
  );
  const enabledKeys = new Set(context.enabledModuleKeys);
  const defaultKeys = new Set(
    (templateResult.data ?? [])
      .filter((module) => module.enabled_by_default)
      .map((module) => module.module_key),
  );
  const modules = moduleRegistry
    .filter((module) => availableKeys.has(module.key))
    .map((module) => ({
      ...module,
      enabled: enabledKeys.has(module.key),
      enabledByDefault: defaultKeys.has(module.key),
    }));

  return (
    <section className="module-manager">
      <header className="module-manager-heading">
        <p className="onboarding-eyebrow">Workspace setup</p>
        <h1>Manage modules</h1>
        <p>
          Choose which available Orbis features appear for this business. This
          does not change what each team role is allowed to do.
        </p>
      </header>
      <ModuleManager
        canManage={
          context.membership.role === "owner" ||
          context.membership.role === "admin"
        }
        modules={modules}
      />
    </section>
  );
}
