import Link from "next/link";
import { BusinessForm } from "@/components/onboarding/business-form";
import { createClient } from "@/lib/supabase/server";

export default async function NewBusinessPage() {
  const supabase = await createClient();
  const { data: industryTemplates, error } = await supabase
    .from("industry_templates")
    .select("industry_key, name, description")
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw error;
  }

  return (
    <section className="onboarding-content workspace-create-content">
      <Link className="workspace-create-back" href="/dashboard">
        Back to dashboard
      </Link>
      <p className="onboarding-eyebrow">New workspace</p>
      <h1>Create another business.</h1>
      <p className="onboarding-intro">
        Set up a separate workspace for another business you manage.
      </p>
      <div className="onboarding-card">
        <BusinessForm
          industryTemplates={industryTemplates ?? []}
          submitLabel="Create business"
        />
      </div>
    </section>
  );
}
