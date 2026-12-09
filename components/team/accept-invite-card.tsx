"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { acceptInvitationAction } from "@/app/invite/[token]/actions";

type AcceptInviteCardProps = {
  token: string;
  businessName: string;
  invitedEmail: string;
  role: "owner" | "admin" | "member";
  status: string;
  isExpired: boolean;
  signedInEmail: string | null;
};

export function AcceptInviteCard({
  token,
  businessName,
  invitedEmail,
  role,
  status,
  isExpired,
  signedInEmail,
}: AcceptInviteCardProps) {
  const router = useRouter();
  const [isAccepting, setIsAccepting] = useState(false);
  const acceptInProgress = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");

  const isPending = status === "pending" && !isExpired;
  const emailMatches =
    Boolean(signedInEmail) &&
    signedInEmail?.toLowerCase() === invitedEmail.toLowerCase();
  const nextPath = `/invite/${token}`;

  async function handleAccept() {
    if (acceptInProgress.current) return;
    acceptInProgress.current = true;
    setIsAccepting(true);
    setErrorMessage("");

    try {
      const result = await acceptInvitationAction(token);
      if (!result.success) {
        setErrorMessage(
          result.message ?? "We couldn't accept this invitation.",
        );
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't accept this invitation.",
      );
    } finally {
      acceptInProgress.current = false;
      setIsAccepting(false);
    }
  }

  return (
    <div className="onboarding-card">
      {!isPending ? (
        <div className="settings-form">
          <p className="customer-page-error" role="alert">
            {status === "accepted"
              ? "This invitation has already been accepted."
              : status === "revoked"
                ? "This invitation has been revoked by a workspace admin."
                : "This invitation has expired. Ask a workspace owner or admin for a new invite."}
          </p>
          <div className="settings-form-actions">
            <Link className="customer-primary-button" href="/dashboard">
              Go to dashboard
            </Link>
          </div>
        </div>
      ) : !signedInEmail ? (
        <div className="settings-form">
          <p className="settings-muted-note">
            You&apos;ve been invited to join <strong>{businessName}</strong> as{" "}
            <strong>{role === "admin" ? "an Admin" : "a Member"}</strong> using{" "}
            <strong>{invitedEmail}</strong>.
          </p>
          <div className="customer-dialog-actions">
            <Link
              className="customer-secondary-button"
              href={`/login?next=${encodeURIComponent(nextPath)}`}
            >
              Sign in
            </Link>
            <Link
              className="customer-primary-button"
              href={`/signup?next=${encodeURIComponent(nextPath)}`}
            >
              Create account
            </Link>
          </div>
        </div>
      ) : !emailMatches ? (
        <div className="settings-form">
          <p className="customer-page-error" role="alert">
            This invitation was sent to <strong>{invitedEmail}</strong>, but you
            are signed in as <strong>{signedInEmail}</strong>. Sign out and
            sign in with the invited email address to accept.
          </p>
          <div className="customer-dialog-actions">
            <Link className="customer-secondary-button" href="/dashboard">
              Back to dashboard
            </Link>
          </div>
        </div>
      ) : (
        <div className="settings-form">
          <p className="settings-muted-note">
            Signed in as <strong>{signedInEmail}</strong>. Join{" "}
            <strong>{businessName}</strong> as{" "}
            <strong>{role === "admin" ? "an Admin" : "a Member"}</strong>.
          </p>
          {errorMessage && (
            <p className="customer-page-error" role="alert">
              {errorMessage}
            </p>
          )}
          <div className="customer-dialog-actions">
            <Link className="customer-secondary-button" href="/dashboard">
              Cancel
            </Link>
            <button
              className="customer-primary-button"
              disabled={isAccepting}
              onClick={handleAccept}
              type="button"
            >
              {isAccepting ? "Joining..." : `Join ${businessName}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
