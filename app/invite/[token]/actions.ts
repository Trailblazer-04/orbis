"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/business-workspace";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/team";

export async function acceptInvitationAction(
  token: string,
): Promise<{ success: boolean; message?: string }> {
  const parsed = invitationTokenSchema.safeParse(token);
  if (!parsed.success) {
    return { success: false, message: "Invalid invitation link." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Sign in with the invited email address to accept.",
    };
  }

  const { data: businessId, error } = await supabase.rpc(
    "accept_business_invitation",
    { p_token: parsed.data },
  );

  if (error || !businessId) {
    return {
      success: false,
      message:
        error?.message ?? "This invitation could not be accepted.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, businessId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath("/dashboard", "layout");
  return { success: true };
}
