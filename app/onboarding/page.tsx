import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";
import { OnboardingHub } from "@/components/onboarding/onboarding-hub";
import { createClient } from "@/lib/supabase/server";
import { getPendingInvitationsForEmail } from "@/lib/team-invitations";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership, error } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (membership) {
    redirect("/dashboard");
  }

  const [{ data: industryTemplates, error: templatesError }, pendingInvitations] =
    await Promise.all([
      supabase
        .from("industry_templates")
        .select("industry_key, name, description")
        .eq("is_active", true)
        .order("name"),
      getPendingInvitationsForEmail(user.email),
    ]);

  if (templatesError) {
    throw templatesError;
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="brand" href="/onboarding">
          <span className="brand-mark" aria-hidden="true">
            ◉
          </span>
          Orbis
        </Link>
        <LogoutButton />
      </header>

      <section className="onboarding-content">
        <p className="onboarding-eyebrow">Welcome to Orbis</p>
        <h1>
          {pendingInvitations.length > 0
            ? "Join your team or create a workspace."
            : "Choose how you want to get started."}
        </h1>
        <p className="onboarding-intro">
          Create a new business workspace as an owner, or join an existing
          business with your invitation.
        </p>

        <OnboardingHub
          industryTemplates={industryTemplates ?? []}
          pendingInvitations={pendingInvitations}
          userEmail={user.email ?? ""}
        />
      </section>
    </main>
  );
}
