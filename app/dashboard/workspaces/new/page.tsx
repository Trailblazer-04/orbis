import Link from "next/link";
import { BusinessForm } from "@/components/onboarding/business-form";

export default function NewBusinessPage() {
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
        <BusinessForm submitLabel="Create business" />
      </div>
    </section>
  );
}
