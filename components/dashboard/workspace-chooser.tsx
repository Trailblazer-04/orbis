"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { switchActiveBusiness } from "@/app/dashboard/workspace-actions";

export type WorkspaceChoice = {
  id: string;
  name: string;
  industryKey: string;
  role: "owner" | "admin" | "member";
};

function formatRoleLabel(role: WorkspaceChoice["role"]) {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  return "Member";
}

function formatIndustryLabel(industryKey: string) {
  return industryKey
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function WorkspaceChooser({
  workspaces,
}: {
  workspaces: WorkspaceChoice[];
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSelect(businessId: string) {
    setSelectedId(businessId);
    setErrorMessage(null);

    startTransition(async () => {
      const result = await switchActiveBusiness(businessId);
      if (!result.success) {
        setSelectedId(null);
        setErrorMessage(result.message ?? "Could not open workspace.");
        return;
      }

      router.refresh();
    });
  }

  return (
    <section className="dashboard-section-page">
      <p className="dashboard-eyebrow">Workspaces</p>
      <h1>Choose a business to open.</h1>
      <p className="onboarding-intro">
        You belong to multiple workspaces. Select which business you want to
        manage now—you can switch anytime from the sidebar.
      </p>

      {errorMessage && (
        <p className="customer-page-error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="workspace-chooser-grid">
        {workspaces.map((workspace) => {
          const isOpening = isPending && selectedId === workspace.id;
          return (
            <button
              key={workspace.id}
              type="button"
              className="workspace-chooser-card"
              disabled={isPending}
              onClick={() => handleSelect(workspace.id)}
            >
              <div className="workspace-chooser-card-top">
                <strong>{workspace.name}</strong>
                <span className="workspace-role-pill">
                  {formatRoleLabel(workspace.role)}
                </span>
              </div>
              <span className="workspace-chooser-industry">
                {formatIndustryLabel(workspace.industryKey)}
              </span>
              <span className="workspace-chooser-cta">
                {isOpening ? "Opening workspace..." : "Open workspace →"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="workspace-chooser-actions">
        <Link
          className="customer-secondary-button"
          href="/dashboard/workspaces/new"
        >
          + Create or join another business
        </Link>
      </div>
    </section>
  );
}
