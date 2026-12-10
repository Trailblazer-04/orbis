"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { acceptInvitationAction } from "@/app/invite/[token]/actions";
import { BusinessForm } from "@/components/onboarding/business-form";

export type PendingOnboardingInvitation = {
  id: string;
  token: string;
  businessName: string;
  role: "owner" | "admin" | "member";
  expiresAt: string;
};

type OnboardingHubProps = {
  userEmail: string;
  industryTemplates: {
    industry_key: string;
    name: string;
    description: string;
  }[];
  pendingInvitations: PendingOnboardingInvitation[];
  createSubmitLabel?: string;
  showLaterLink?: boolean;
};

function extractInvitationToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const uuidMatch = trimmed.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
  return uuidMatch ? uuidMatch[0] : null;
}

export function OnboardingHub({
  userEmail,
  industryTemplates,
  pendingInvitations,
  createSubmitLabel,
  showLaterLink = true,
}: OnboardingHubProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">(
    pendingInvitations.length > 0 ? "join" : "create",
  );
  const [inviteInput, setInviteInput] = useState("");
  const [joiningToken, setJoiningToken] = useState<string | null>(null);
  const [joinError, setJoinError] = useState("");
  const joinInProgress = useRef(false);

  async function joinWithToken(token: string) {
    if (joinInProgress.current) return;
    joinInProgress.current = true;
    setJoiningToken(token);
    setJoinError("");

    try {
      const result = await acceptInvitationAction(token);
      if (!result.success) {
        setJoinError(
          result.message ?? "We couldn't accept this invitation.",
        );
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setJoinError(
        error instanceof Error
          ? error.message
          : "We couldn't accept this invitation.",
      );
    } finally {
      joinInProgress.current = false;
      setJoiningToken(null);
    }
  }

  async function handleInviteLinkSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError("");

    const token = extractInvitationToken(inviteInput);
    if (!token) {
      setJoinError(
        "Paste a valid Orbis invitation link (e.g. /invite/...) or invitation code.",
      );
      return;
    }

    await joinWithToken(token);
  }

  return (
    <div className="onboarding-hub">
      <div
        className="onboarding-mode-switch"
        role="tablist"
        aria-label="Onboarding path"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "create"}
          className={`onboarding-mode-tab${mode === "create" ? " is-active" : ""}`}
          onClick={() => {
            setMode("create");
            setJoinError("");
          }}
        >
          <strong>Create a business</strong>
          <span>Set up a new workspace as owner</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === "join"}
          className={`onboarding-mode-tab${mode === "join" ? " is-active" : ""}`}
          onClick={() => {
            setMode("join");
            setJoinError("");
          }}
        >
          <strong>
            Join a business
            {pendingInvitations.length > 0 && (
              <span className="onboarding-invite-count">
                {pendingInvitations.length}
              </span>
            )}
          </strong>
          <span>Accept a team invite or paste an invite link</span>
        </button>
      </div>

      <div className="onboarding-card">
        {mode === "create" ? (
          <BusinessForm
            industryTemplates={industryTemplates}
            submitLabel={createSubmitLabel}
          />
        ) : (
          <div className="settings-form">
            {pendingInvitations.length > 0 ? (
              <div className="onboarding-invite-section">
                <h2 className="onboarding-section-title">
                  Pending invitations for {userEmail}
                </h2>
                <div className="onboarding-invite-list">
                  {pendingInvitations.map((invite) => (
                    <div key={invite.id} className="onboarding-invite-item">
                      <div className="onboarding-invite-meta">
                        <strong>{invite.businessName}</strong>
                        <span>
                          Role:{" "}
                          {invite.role === "admin"
                            ? "Admin"
                            : invite.role === "owner"
                              ? "Owner"
                              : "Member"}{" "}
                          · Expires{" "}
                          {new Date(invite.expiresAt).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="customer-primary-button"
                        disabled={joiningToken !== null}
                        onClick={() => joinWithToken(invite.token)}
                      >
                        {joiningToken === invite.token
                          ? "Joining..."
                          : "Join workspace"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="settings-muted-note">
                No pending invitations were found for{" "}
                <strong>{userEmail}</strong>. Paste an invitation link or code
                from your workspace owner or admin below.
              </p>
            )}

            <form
              className="onboarding-invite-form"
              onSubmit={handleInviteLinkSubmit}
            >
              <label htmlFor="inviteLinkInput">
                Invitation link or code
              </label>
              <div className="onboarding-invite-input-row">
                <input
                  id="inviteLinkInput"
                  name="inviteLink"
                  type="text"
                  placeholder="https://.../invite/... or invitation UUID"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  disabled={joiningToken !== null}
                />
                <button
                  type="submit"
                  className="customer-primary-button"
                  disabled={joiningToken !== null || !inviteInput.trim()}
                >
                  {joiningToken ? "Joining..." : "Join"}
                </button>
              </div>
            </form>

            {joinError && (
              <p className="customer-page-error" role="alert">
                {joinError}
              </p>
            )}
          </div>
        )}
      </div>

      {showLaterLink && (
        <div className="onboarding-footer-links">
          <Link className="onboarding-later-link" href="/">
            Not ready yet? Leave onboarding until later
          </Link>
        </div>
      )}
    </div>
  );
}
