import Link from "next/link";
import { redirect } from "next/navigation";
import { OnboardingHub } from "@/components/onboarding/onboarding-hub";
import { createClient } from "@/lib/supabase/server";
import { getPendingInvitationsForEmail } from "@/lib/team-invitations";

export default async function NewBusinessPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: industryTemplates, error }, pendingInvitations] =
    await Promise.all([
      supabase
        .from("industry_templates")
        .select("industry_key, name, description")
        .eq("is_active", true)
        .order("name"),
      getPendingInvitationsForEmail(user.email),
    ]);

  if (error) {
    throw error;
  }

  return (
    <section className="onboarding-content workspace-create-content">
      <Link className="workspace-create-back" href="/dashboard">
        Back to dashboard
      </Link>
      <p className="onboarding-eyebrow">Workspaces</p>
      <h1>Create or join a business.</h1>
      <p className="onboarding-intro">
        Start a new workspace you own, or accept an invitation to join another
        business—your existing workspaces stay intact.
      </p>
      <OnboardingHub
        createSubmitLabel="Create business"
        industryTemplates={industryTemplates ?? []}
        pendingInvitations={pendingInvitations}
        showLaterLink={false}
        userEmail={user.email ?? ""}
      />
    </section>
  );
}
