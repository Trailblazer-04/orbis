"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  invitationIdSchema,
  teamInviteSchema,
  teamMemberRoleSchema,
  teamUserIdSchema,
  type TeamActionResult,
} from "@/lib/validations/team";

async function getTeamManager() {
  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage team members.",
    } as const;
  }
  if (context.status === "no-business") {
    return {
      error: "Create or join a business workspace first.",
    } as const;
  }
  if (context.status === "error") {
    console.error("[Team] Workspace context failed.", {
      code: context.error.code,
    });
    return {
      error: "The active workspace could not be verified.",
    } as const;
  }

  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can manage team members.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
    userId: context.user.id,
    role: context.membership.role,
  } as const;
}

async function getRequestOrigin() {
  const headerStore = await headers();
  const origin = headerStore.get("origin");
  if (origin) {
    return origin.replace(/\/$/, "");
  }

  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  if (!host) {
    return null;
  }

  const protocol =
    headerStore.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");
  return `${protocol}://${host}`;
}

export async function inviteTeamMemberAction(
  formData: FormData,
): Promise<TeamActionResult> {
  const parsed = teamInviteSchema.safeParse({
    email: formData.get("email"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      fieldErrors: {
        email: errors.email?.[0],
        role: errors.role?.[0],
      },
    };
  }

  const manager = await getTeamManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data: members, error: membersError } = await manager.supabase.rpc(
    "get_business_team_members",
    { p_business_id: manager.businessId },
  );

  if (membersError) {
    console.error("[Team] Failed to check existing members.", {
      code: membersError.code,
    });
    return {
      success: false,
      message: "We couldn't verify existing team members. Please try again.",
    };
  }

  const alreadyMember = (members ?? []).some(
    (member) => member.email?.toLowerCase() === parsed.data.email,
  );
  if (alreadyMember) {
    return {
      success: false,
      fieldErrors: {
        email: "This person is already a member of this workspace.",
      },
    };
  }

  const { data: invitation, error: insertError } = await manager.supabase
    .from("business_invitations")
    .insert({
      business_id: manager.businessId,
      email: parsed.data.email,
      role: parsed.data.role,
      invited_by: manager.userId,
    })
    .select("id, token, email, role")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        success: false,
        fieldErrors: {
          email: "A pending invitation already exists for this email address.",
        },
      };
    }
    if (insertError.code === "PGRST205" || insertError.code === "42P01") {
      return {
        success: false,
        message:
          "The team invitations migration is not installed yet. Apply the latest Supabase migration and try again.",
      };
    }
    console.error("[Team] Failed to create invitation.", {
      code: insertError.code,
    });
    return {
      success: false,
      message: "We couldn't create the invitation. Please try again.",
    };
  }

  const invitePath = `/invite/${invitation.token}`;
  let emailSent = false;
  let deliveryNote =
    "Invitation created. Share the invite link below with them to join.";

  if (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const origin = await getRequestOrigin();
      const adminClient = createAdminClient();
      const redirectTo = origin
        ? `${origin}/auth/callback?next=${encodeURIComponent(invitePath)}`
        : undefined;

      const { error: inviteEmailError } =
        await adminClient.auth.admin.inviteUserByEmail(invitation.email, {
          redirectTo,
        });

      if (!inviteEmailError) {
        emailSent = true;
        deliveryNote = `Invitation email sent to ${invitation.email}. You can also copy the invite link below.`;
      } else if (
        /already been registered|already exists|email_exists/i.test(
          inviteEmailError.message,
        )
      ) {
        deliveryNote = `${invitation.email} already has an Orbis account. Share the invite link below so they can accept and join.`;
      } else {
        console.warn("[Team] Supabase invite email could not be sent.", {
          message: inviteEmailError.message,
        });
        deliveryNote =
          "Invitation saved, but email delivery failed. Share the invite link below directly.";
      }
    } catch (error) {
      console.warn("[Team] Admin invite email attempt failed.", {
        name: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }

  revalidatePath("/dashboard/team");
  return {
    success: true,
    emailSent,
    invitePath,
    message: deliveryNote,
  };
}

export async function revokeTeamInvitationAction(
  invitationId: string,
): Promise<TeamActionResult> {
  const idResult = invitationIdSchema.safeParse(invitationId);
  if (!idResult.success) {
    return { success: false, message: "Invalid invitation." };
  }

  const manager = await getTeamManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("business_invitations")
    .update({ status: "revoked" })
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[Team] Failed to revoke invitation.", { code: error.code });
    return {
      success: false,
      message: "We couldn't revoke this invitation. Please try again.",
    };
  }
  if (!data) {
    return {
      success: false,
      message: "This invitation is no longer pending.",
    };
  }

  revalidatePath("/dashboard/team");
  return { success: true, message: "Invitation revoked." };
}

export async function updateTeamMemberRoleAction(
  userId: string,
  nextRole: string,
): Promise<TeamActionResult> {
  const userIdResult = teamUserIdSchema.safeParse(userId);
  const roleResult = teamMemberRoleSchema.safeParse(nextRole);
  if (!userIdResult.success || !roleResult.success) {
    return { success: false, message: "Choose a valid member and role." };
  }

  const manager = await getTeamManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  if (userIdResult.data === manager.userId && manager.role === "owner") {
    return {
      success: false,
      message: "The workspace owner's role cannot be changed.",
    };
  }

  const { data, error } = await manager.supabase
    .from("business_members")
    .update({ role: roleResult.data })
    .eq("business_id", manager.businessId)
    .eq("user_id", userIdResult.data)
    .neq("role", "owner")
    .select("user_id, role")
    .maybeSingle();

  if (error) {
    console.error("[Team] Failed to update member role.", { code: error.code });
    return {
      success: false,
      message: "We couldn't update this member's role. Please try again.",
    };
  }
  if (!data) {
    return {
      success: false,
      message:
        "This member could not be updated. Owner roles cannot be changed.",
    };
  }

  revalidatePath("/dashboard/team");
  revalidatePath("/dashboard/settings");
  return {
    success: true,
    message: `Role updated to ${roleResult.data === "admin" ? "Admin" : "Member"}.`,
  };
}

export async function removeTeamMemberAction(
  userId: string,
): Promise<TeamActionResult> {
  const userIdResult = teamUserIdSchema.safeParse(userId);
  if (!userIdResult.success) {
    return { success: false, message: "Invalid team member." };
  }

  const manager = await getTeamManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  if (userIdResult.data === manager.userId) {
    return {
      success: false,
      message: "You cannot remove yourself from the workspace here.",
    };
  }

  const { data, error } = await manager.supabase
    .from("business_members")
    .delete()
    .eq("business_id", manager.businessId)
    .eq("user_id", userIdResult.data)
    .neq("role", "owner")
    .select("user_id")
    .maybeSingle();

  if (error) {
    console.error("[Team] Failed to remove member.", { code: error.code });
    return {
      success: false,
      message: "We couldn't remove this member. Please try again.",
    };
  }
  if (!data) {
    return {
      success: false,
      message:
        "This member could not be removed. Workspace owners cannot be removed.",
    };
  }

  revalidatePath("/dashboard/team");
  revalidatePath("/dashboard/settings");
  return { success: true, message: "Member removed from workspace." };
}
