import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { AcceptInviteCard } from "@/components/team/accept-invite-card";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/team";

export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const parsedToken = invitationTokenSchema.safeParse(token);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const previewResult = parsedToken.success
    ? await supabase.rpc("get_business_invitation_preview", {
        p_token: parsedToken.data,
      })
    : { data: null, error: null };

  const invitation = previewResult.data?.[0] ?? null;
  const isExpired = invitation
    ? new Date(invitation.expires_at).getTime() <= Date.now()
    : false;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">
            ◉
          </span>
          Orbis
        </Link>
        {user ? <LogoutButton /> : <Link href="/login">Sign in</Link>}
      </header>

      <section className="onboarding-content">
        <p className="onboarding-eyebrow">Workspace invitation</p>
        {!invitation ? (
          <>
            <h1>Invitation not found.</h1>
            <p className="onboarding-intro">
              This invitation link is invalid or no longer available.
            </p>
            <div className="onboarding-card">
              <Link className="customer-primary-button" href="/dashboard">
                Go to dashboard
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1>Join {invitation.business_name}</h1>
            <p className="onboarding-intro">
              Review your workspace invitation below to get started.
            </p>
            <AcceptInviteCard
              businessName={invitation.business_name}
              invitedEmail={invitation.email}
              isExpired={isExpired}
              role={invitation.role}
              signedInEmail={user?.email ?? null}
              status={invitation.status}
              token={token}
            />
          </>
        )}
      </section>
    </main>
  );
}
