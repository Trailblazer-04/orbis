import "server-only";

import type { PendingOnboardingInvitation } from "@/components/onboarding/onboarding-hub";
import { createAdminClient } from "@/lib/supabase/admin";

export async function getPendingInvitationsForEmail(
  email: string | null | undefined,
): Promise<PendingOnboardingInvitation[]> {
  if (!email?.trim()) return [];

  try {
    const admin = createAdminClient();
    const { data: invites } = await admin
      .from("business_invitations")
      .select("id, token, role, expires_at, businesses(name)")
      .ilike("email", email.trim())
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });

    return (invites ?? []).map((invite) => {
      const biz = Array.isArray(invite.businesses)
        ? invite.businesses[0]
        : invite.businesses;
      return {
        id: invite.id,
        token: invite.token,
        businessName: biz?.name ?? "Orbis Workspace",
        role: invite.role,
        expiresAt: invite.expires_at,
      };
    });
  } catch {
    return [];
  }
}
