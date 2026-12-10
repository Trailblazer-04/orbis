import "server-only";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  getModuleDefinition,
  isModuleAvailable,
  type ModuleKey,
} from "@/lib/modules/registry";
import type { Database } from "@/types/database";

export const ACTIVE_BUSINESS_COOKIE = "orbis-active-business";

type WorkspaceMembership = Pick<
  Database["public"]["Tables"]["business_members"]["Row"],
  "business_id" | "role" | "created_at"
>;

type WorkspaceError = {
  message: string;
  code?: string;
};

type WorkspaceContextResult =
  | { status: "unauthenticated" }
  | { status: "no-business" }
  | { status: "error"; error: WorkspaceError }
  | {
      status: "ready";
      supabase: Awaited<ReturnType<typeof createClient>>;
      user: NonNullable<
        Awaited<ReturnType<Awaited<ReturnType<typeof createClient>>["auth"]["getUser"]>>["data"]["user"]
      >;
      membership: WorkspaceMembership;
      memberships: WorkspaceMembership[];
      businessId: string;
      industryKey: string;
      hasExplicitSelection: boolean;
      enabledModuleKeys: string[];
    };

type ModuleCheckedWorkspaceContext =
  | WorkspaceContextResult
  | { status: "module-disabled"; requiredModule: ModuleKey };

export function getActiveBusinessContext(): Promise<WorkspaceContextResult>;
export function getActiveBusinessContext(
  requiredModule: ModuleKey,
): Promise<ModuleCheckedWorkspaceContext>;
export async function getActiveBusinessContext(
  requiredModule?: ModuleKey,
): Promise<ModuleCheckedWorkspaceContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    return { status: "error" as const, error: authError };
  }
  if (!user) {
    return { status: "unauthenticated" as const };
  }

  const { data: memberships, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id, role, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true });

  if (membershipError) {
    return { status: "error" as const, error: membershipError };
  }
  if (!memberships?.length) {
    return { status: "no-business" as const };
  }

  const cookieStore = await cookies();
  const selectedBusinessId = cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value;
  const matchedMembership = memberships.find(
    (item) => item.business_id === selectedBusinessId,
  );
  const hasExplicitSelection = Boolean(matchedMembership);
  const membership = matchedMembership ?? memberships[0];
  const [businessResult, enabledModulesResult, activeModulesResult] =
    await Promise.all([
      supabase
        .from("businesses")
        .select("industry_key")
        .eq("id", membership.business_id)
        .single(),
      supabase
        .from("business_modules")
        .select("module_key")
        .eq("business_id", membership.business_id),
      supabase
        .from("module_catalog")
        .select("module_key")
        .eq("is_active", true),
    ]);

  if (businessResult.error) {
    return { status: "error" as const, error: businessResult.error };
  }
  if (enabledModulesResult.error) {
    return { status: "error" as const, error: enabledModulesResult.error };
  }
  if (activeModulesResult.error) {
    return { status: "error" as const, error: activeModulesResult.error };
  }

  const { data: availableModules, error: availableModulesError } =
    await supabase
      .from("industry_template_modules")
      .select("module_key")
      .eq("industry_key", businessResult.data.industry_key)
      .eq("is_available", true);

  if (availableModulesError) {
    return { status: "error" as const, error: availableModulesError };
  }

  const activeModuleKeys = new Set(
    (activeModulesResult.data ?? []).map((module) => module.module_key),
  );
  const availableModuleKeys = new Set(
    (availableModules ?? []).map((module) => module.module_key),
  );
  const enabledModuleKeys = (enabledModulesResult.data ?? [])
    .map((module) => module.module_key)
    .filter(
      (moduleKey) =>
        activeModuleKeys.has(moduleKey) && availableModuleKeys.has(moduleKey),
    );
  const enabledModuleSet = new Set(enabledModuleKeys);

  if (!enabledModuleSet.has("overview")) {
    return {
      status: "error" as const,
      error: new Error(
        "The selected business is missing its core Overview module.",
      ),
    };
  }

  if (requiredModule) {
    const module = getModuleDefinition(requiredModule);
    if (!module || !isModuleAvailable(module, enabledModuleSet)) {
      return {
        status: "module-disabled" as const,
        requiredModule,
      };
    }
  }

  return {
    status: "ready" as const,
    supabase,
    user,
    membership,
    memberships,
    businessId: membership.business_id,
    industryKey: businessResult.data.industry_key,
    hasExplicitSelection,
    enabledModuleKeys,
  };
}
