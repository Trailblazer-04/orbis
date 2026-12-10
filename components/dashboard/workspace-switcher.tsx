"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { switchActiveBusiness } from "@/app/dashboard/workspace-actions";

type WorkspaceOption = {
  id: string;
  name: string;
  role: "owner" | "admin" | "member";
};

type WorkspaceSwitcherProps = {
  activeBusinessId: string;
  workspaces: WorkspaceOption[];
};

function formatRoleLabel(role: WorkspaceOption["role"]) {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  return "Member";
}

export function WorkspaceSwitcher({
  activeBusinessId,
  workspaces,
}: WorkspaceSwitcherProps) {
  const router = useRouter();
  const [selectedBusinessId, setSelectedBusinessId] =
    useState(activeBusinessId);
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelectedBusinessId(activeBusinessId);
  }, [activeBusinessId]);

  const activeWorkspace = workspaces.find((w) => w.id === selectedBusinessId);

  function handleChange(businessId: string) {
    setSelectedBusinessId(businessId);
    setErrorMessage(null);

    startTransition(async () => {
      const result = await switchActiveBusiness(businessId);
      if (!result.success) {
        setSelectedBusinessId(activeBusinessId);
        setErrorMessage(result.message ?? "Workspace switch failed.");
        return;
      }

      router.refresh();
    });
  }

  return (
    <div className="workspace-switcher" data-tour="workspace-switcher">
      <div className="workspace-switcher-header">
        <label className="sidebar-business-label" htmlFor="workspace-select">
          BUSINESS WORKSPACE
        </label>
        {activeWorkspace && (
          <span className="workspace-role-pill">
            {formatRoleLabel(activeWorkspace.role)}
          </span>
        )}
      </div>
      <select
        aria-label="Switch business workspace"
        disabled={isPending}
        id="workspace-select"
        onChange={(event) => handleChange(event.currentTarget.value)}
        value={selectedBusinessId}
      >
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name} ({formatRoleLabel(workspace.role)})
          </option>
        ))}
      </select>
      {errorMessage && (
        <p className="workspace-switcher-error" role="alert">
          {errorMessage}
        </p>
      )}
      <Link className="workspace-create-link" href="/dashboard/workspaces/new">
        + Create or join business
      </Link>
    </div>
  );
}
