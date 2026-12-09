"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import {
  inviteTeamMemberAction,
  removeTeamMemberAction,
  revokeTeamInvitationAction,
  updateTeamMemberRoleAction,
} from "@/app/dashboard/team/actions";
import type {
  TeamActionResult,
  TeamInvitationRecord,
  TeamMemberRecord,
} from "@/lib/validations/team";

type TeamManagementProps = {
  members: TeamMemberRecord[];
  invitations: TeamInvitationRecord[];
  currentUserId: string;
  currentUserRole: "owner" | "admin" | "member";
  canManage: boolean;
  loadError: string | null;
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const roleLabels: Record<"owner" | "admin" | "member", string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

function getInitials(name: string | null, email: string | null) {
  const source = name?.trim() || email?.split("@")[0] || "U";
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export function TeamManagement({
  members,
  invitations,
  currentUserId,
  currentUserRole,
  canManage,
  loadError,
}: TeamManagementProps) {
  const router = useRouter();
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
  const [isInviting, setIsInviting] = useState(false);
  const inviteInProgress = useRef(false);
  const [inviteResult, setInviteResult] = useState<TeamActionResult | null>(
    null,
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [pendingInviteId, setPendingInviteId] = useState<string | null>(null);
  const [pageFeedback, setPageFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<TeamMemberRecord | null>(
    null,
  );
  const [isRemoving, setIsRemoving] = useState(false);

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || inviteInProgress.current) return;

    inviteInProgress.current = true;
    setIsInviting(true);
    setInviteResult(null);
    setPageFeedback(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response = await inviteTeamMemberAction(formData);
      setInviteResult(response);

      if (response.success) {
        setInviteEmail("");
        setInviteRole("member");
        router.refresh();
      }
    } catch (error) {
      setInviteResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't send this invitation. Please try again.",
      });
    } finally {
      inviteInProgress.current = false;
      setIsInviting(false);
    }
  }

  async function handleCopyInviteLink(invitePath: string, key: string) {
    try {
      const fullUrl = `${window.location.origin}${invitePath}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  async function handleRoleChange(userId: string, nextRole: string) {
    if (!canManage || pendingUserId) return;
    setPendingUserId(userId);
    setPageFeedback(null);

    try {
      const response = await updateTeamMemberRoleAction(userId, nextRole);
      setPageFeedback({
        type: response.success ? "success" : "error",
        text:
          response.message ??
          (response.success
            ? "Role updated."
            : "We couldn't update that role."),
      });
      if (response.success) {
        router.refresh();
      }
    } catch {
      setPageFeedback({
        type: "error",
        text: "We couldn't update this member's role. Please try again.",
      });
    } finally {
      setPendingUserId(null);
    }
  }

  async function handleRemoveMember() {
    if (!canManage || !memberToRemove || isRemoving) return;
    setIsRemoving(true);
    setPageFeedback(null);

    try {
      const response = await removeTeamMemberAction(memberToRemove.user_id);
      setPageFeedback({
        type: response.success ? "success" : "error",
        text:
          response.message ??
          (response.success
            ? "Member removed."
            : "We couldn't remove this member."),
      });
      if (response.success) {
        setMemberToRemove(null);
        router.refresh();
      }
    } catch {
      setPageFeedback({
        type: "error",
        text: "We couldn't remove this member. Please try again.",
      });
    } finally {
      setIsRemoving(false);
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    if (!canManage || pendingInviteId) return;
    setPendingInviteId(invitationId);
    setPageFeedback(null);

    try {
      const response = await revokeTeamInvitationAction(invitationId);
      setPageFeedback({
        type: response.success ? "success" : "error",
        text:
          response.message ??
          (response.success
            ? "Invitation revoked."
            : "We couldn't revoke that invitation."),
      });
      if (response.success) {
        router.refresh();
      }
    } catch {
      setPageFeedback({
        type: "error",
        text: "We couldn't revoke this invitation. Please try again.",
      });
    } finally {
      setPendingInviteId(null);
    }
  }

  const inviteFieldErrors =
    inviteResult && !inviteResult.success
      ? inviteResult.fieldErrors
      : undefined;

  return (
    <section className="settings-page">
      <header className="module-manager-heading">
        <p className="overview-eyebrow">WORKSPACE</p>
        <h1>Team &amp; members</h1>
        <p>
          {canManage
            ? "View everyone with access to this workspace, invite teammates, and manage Admin and Member roles."
            : "View the members who have access to this workspace. Only owners and admins can manage team access."}
        </p>
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {pageFeedback && (
        <p
          className={
            pageFeedback.type === "success"
              ? "settings-success-notice"
              : "customer-page-error"
          }
          role={pageFeedback.type === "error" ? "alert" : "status"}
        >
          {pageFeedback.text}
        </p>
      )}

      {canManage && (
        <article className="settings-card">
          <div className="settings-card-header">
            <div>
              <h2>Invite a team member</h2>
              <p>
                Send an invitation to join this workspace. They will only appear
                in the member list after accepting.
              </p>
            </div>
            <span className={`settings-role-pill role-${currentUserRole}`}>
              {roleLabels[currentUserRole]}
            </span>
          </div>

          <form className="team-invite-form" onSubmit={handleInvite}>
            <div className="form-field">
              <label htmlFor="invite-email">Email address</label>
              <input
                aria-describedby={
                  inviteFieldErrors?.email ? "invite-email-error" : undefined
                }
                aria-invalid={Boolean(inviteFieldErrors?.email)}
                disabled={isInviting}
                id="invite-email"
                maxLength={254}
                name="email"
                onChange={(event) => {
                  setInviteEmail(event.currentTarget.value);
                  if (inviteResult) setInviteResult(null);
                }}
                placeholder="teammate@company.com"
                required
                type="email"
                value={inviteEmail}
              />
              {inviteFieldErrors?.email && (
                <span className="field-error" id="invite-email-error">
                  {inviteFieldErrors.email}
                </span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="invite-role">Role</label>
              <select
                disabled={isInviting}
                id="invite-role"
                name="role"
                onChange={(event) =>
                  setInviteRole(event.currentTarget.value as "admin" | "member")
                }
                value={inviteRole}
              >
                <option value="member">Member (view only)</option>
                <option value="admin">Admin (manage operations)</option>
              </select>
              {inviteFieldErrors?.role && (
                <span className="field-error">{inviteFieldErrors.role}</span>
              )}
            </div>

            <div className="team-invite-submit">
              <button
                className="customer-primary-button"
                disabled={isInviting}
                type="submit"
              >
                {isInviting ? "Sending invite..." : "Send invitation"}
              </button>
            </div>
          </form>

          {inviteResult && !inviteResult.success && inviteResult.message && (
            <p className="customer-page-error" role="alert">
              {inviteResult.message}
            </p>
          )}

          {inviteResult?.success && (
            <div className="settings-success-notice team-invite-result" role="status">
              <span>{inviteResult.message}</span>
              {inviteResult.invitePath && (
                <button
                  className="settings-copy-button"
                  onClick={() =>
                    handleCopyInviteLink(inviteResult.invitePath!, "latest")
                  }
                  type="button"
                >
                  {copiedKey === "latest" ? "Link copied" : "Copy invite link"}
                </button>
              )}
            </div>
          )}
        </article>
      )}

      <article className="customers-card">
        <div className="customers-toolbar">
          <div>
            <h2 className="team-section-title">
              Workspace members ({members.length})
            </h2>
          </div>
          {!canManage && (
            <span className="settings-role-pill">Read only</span>
          )}
        </div>

        <div className="team-table-wrap">
          <table className="team-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
                {canManage && <th className="team-actions-col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const isSelf = member.user_id === currentUserId;
                const isOwner = member.role === "owner";
                const canModifyMember = canManage && !isOwner && !isSelf;

                return (
                  <tr key={member.user_id}>
                    <td>
                      <div className="team-member-cell">
                        <span className="customer-avatar">
                          {getInitials(member.full_name, member.email)}
                        </span>
                        <div>
                          <strong>
                            {member.full_name?.trim() ||
                              member.email?.split("@")[0] ||
                              "Orbis user"}
                          </strong>
                          {isSelf && <span className="team-self-tag">You</span>}
                        </div>
                      </div>
                    </td>
                    <td className="team-email-cell">
                      {member.email || "Unavailable"}
                    </td>
                    <td>
                      {canModifyMember ? (
                        <select
                          aria-label={`Role for ${member.full_name || member.email || "member"}`}
                          className="team-role-select"
                          disabled={pendingUserId === member.user_id}
                          onChange={(event) =>
                            void handleRoleChange(
                              member.user_id,
                              event.currentTarget.value,
                            )
                          }
                          value={member.role}
                        >
                          <option value="admin">Admin</option>
                          <option value="member">Member</option>
                        </select>
                      ) : (
                        <span className={`settings-role-pill role-${member.role}`}>
                          {roleLabels[member.role]}
                        </span>
                      )}
                    </td>
                    <td className="team-date-cell">
                      {dateFormatter.format(new Date(member.joined_at))}
                    </td>
                    {canManage && (
                      <td className="team-actions-col">
                        {canModifyMember ? (
                          <button
                            className="customer-secondary-button team-remove-button"
                            disabled={pendingUserId === member.user_id}
                            onClick={() => setMemberToRemove(member)}
                            type="button"
                          >
                            Remove
                          </button>
                        ) : (
                          <span className="team-locked-label">
                            {isOwner ? "Protected" : "Current user"}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>

      {canManage && invitations.length > 0 && (
        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">
              Pending invitations ({invitations.length})
            </h2>
          </div>
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Expires</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((invitation) => {
                  const invitePath = `/invite/${invitation.token}`;
                  return (
                    <tr key={invitation.id}>
                      <td className="team-email-cell">{invitation.email}</td>
                      <td>
                        <span
                          className={`settings-role-pill role-${invitation.role}`}
                        >
                          {roleLabels[invitation.role]}
                        </span>
                      </td>
                      <td className="team-date-cell">
                        {dateFormatter.format(new Date(invitation.expires_at))}
                      </td>
                      <td className="team-actions-col team-invite-actions">
                        <button
                          className="settings-copy-button"
                          onClick={() =>
                            void handleCopyInviteLink(invitePath, invitation.id)
                          }
                          type="button"
                        >
                          {copiedKey === invitation.id ? "Copied" : "Copy link"}
                        </button>
                        <button
                          className="customer-secondary-button team-remove-button"
                          disabled={pendingInviteId === invitation.id}
                          onClick={() =>
                            void handleRevokeInvitation(invitation.id)
                          }
                          type="button"
                        >
                          {pendingInviteId === invitation.id
                            ? "Revoking..."
                            : "Revoke"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {memberToRemove && (
        <div
          className="customer-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isRemoving) {
              setMemberToRemove(null);
            }
          }}
        >
          <section
            aria-labelledby="remove-member-title"
            aria-modal="true"
            className="customer-dialog"
            role="dialog"
          >
            <div className="customer-dialog-heading">
              <div>
                <p className="overview-eyebrow">TEAM ACCESS</p>
                <h2 id="remove-member-title">Remove team member?</h2>
              </div>
              <button
                aria-label="Close dialog"
                className="customer-dialog-close"
                disabled={isRemoving}
                onClick={() => setMemberToRemove(null)}
                type="button"
              >
                ×
              </button>
            </div>
            <div className="customer-delete-content">
              <p>
                Remove{" "}
                <strong>
                  {memberToRemove.full_name?.trim() ||
                    memberToRemove.email ||
                    "this member"}
                </strong>{" "}
                from this workspace? They will immediately lose access to all
                business data.
              </p>
              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isRemoving}
                  onClick={() => setMemberToRemove(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-danger-button"
                  disabled={isRemoving}
                  onClick={handleRemoveMember}
                  type="button"
                >
                  {isRemoving ? "Removing..." : "Remove member"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
