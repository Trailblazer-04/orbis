"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { getModuleDefinition } from "@/lib/modules/registry";

export async function setBusinessModuleEnabledAction(
  moduleKey: string,
  enabled: boolean,
): Promise<{ success: boolean; message?: string }> {
  const module = getModuleDefinition(moduleKey);
  if (!module) {
    return { success: false, message: "That module is not available." };
  }

  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    return { success: false, message: "Sign in again to manage modules." };
  }
  if (context.status === "no-business") {
    return { success: false, message: "Create or join a business first." };
  }
  if (context.status === "error") {
    console.error("[Modules] Workspace context failed.", {
      message: context.error.message,
    });
    return { success: false, message: "The active workspace could not be loaded." };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      success: false,
      message: "Only business owners and admins can manage modules.",
    };
  }

  const { error } = await context.supabase.rpc("set_business_module_enabled", {
    p_business_id: context.businessId,
    p_module_key: module.key,
    p_enabled: enabled,
  });

  if (error) {
    if (error.code === "42501" || error.code === "22023") {
      return { success: false, message: error.message };
    }
    console.error("[Modules] Module update failed.", { code: error.code });
    return {
      success: false,
      message: "We couldn't update this workspace's modules. Please try again.",
    };
  }

  revalidatePath("/dashboard", "layout");
  return {
    success: true,
    message: `${module.name} ${enabled ? "enabled" : "disabled"}.`,
  };
}
