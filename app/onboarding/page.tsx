import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";
import { BusinessForm } from "@/components/onboarding/business-form";
import { createClient } from "@/lib/supabase/server";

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

  const { data: industryTemplates, error: templatesError } = await supabase
    .from("industry_templates")
    .select("industry_key, name, description")
    .eq("is_active", true)
    .order("name");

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
        <h1>Let&apos;s set up your business.</h1>
        <p className="onboarding-intro">
          Add a few details to create your workspace. You can update them later.
        </p>

        <div className="onboarding-card">
          <BusinessForm industryTemplates={industryTemplates ?? []} />
        </div>
      </section>
    </main>
  );
}
