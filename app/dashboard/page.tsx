import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";

export default function DashboardPage() {
  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">
            ◉
          </span>
          Orbis
        </Link>
        <LogoutButton />
      </header>

      <section className="dashboard-content">
        <h1>Welcome to Orbis.</h1>
        <p>You&apos;re signed in to Orbis.</p>
        <div className="dashboard-notice">
          Your business workspace will take shape here. For now, this page
          confirms that your protected session is working.
        </div>
      </section>
    </main>
  );
}
