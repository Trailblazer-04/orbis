import { z } from "zod";

export const teamInviteSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(254, "Email address must be 254 characters or fewer."),
  role: z.enum(["admin", "member"], {
    error: "Choose Admin or Member.",
  }),
});

export const teamMemberRoleSchema = z.enum(["admin", "member"], {
  error: "Choose Admin or Member.",
});

export const teamUserIdSchema = z.string().uuid("Invalid team member.");
export const invitationIdSchema = z.string().uuid("Invalid invitation.");
export const invitationTokenSchema = z.string().uuid("Invalid invitation link.");

export type TeamMemberRecord = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: "owner" | "admin" | "member";
  joined_at: string;
};

export type TeamInvitationRecord = {
  id: string;
  email: string;
  role: "owner" | "admin" | "member";
  token: string;
  status: "pending" | "accepted" | "revoked";
  expires_at: string;
  created_at: string;
};

export type TeamActionResult = {
  success: boolean;
  message?: string;
  invitePath?: string;
  emailSent?: boolean;
  fieldErrors?: {
    email?: string;
    role?: string;
  };
};
