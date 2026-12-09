"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  ACTIVE_BUSINESS_COOKIE,
  getActiveBusinessContext,
} from "@/lib/business-workspace";

const businessIdSchema = z.string().uuid();

export async function switchActiveBusiness(businessId: string) {
  const parsedBusinessId = businessIdSchema.safeParse(businessId);
  if (!parsedBusinessId.success) {
    return { success: false, message: "Choose a valid business workspace." };
  }

  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    return {
      success: false,
      message: "Your session has expired. Sign in again to switch workspaces.",
    };
  }
  if (context.status === "no-business") {
    return {
      success: false,
      message: "You don't belong to a business workspace yet.",
    };
  }
  if (context.status === "error") {
    console.error("[Workspace] Membership verification failed.", {
      code: context.error.code,
    });
    return {
      success: false,
      message: "Your business memberships could not be verified.",
    };
  }

  const isMember = context.memberships.some(
    (membership) => membership.business_id === parsedBusinessId.data,
  );
  if (!isMember) {
    return {
      success: false,
      message: "You can only switch to a business you belong to.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, parsedBusinessId.data, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath("/dashboard", "layout");
  return { success: true };
}
