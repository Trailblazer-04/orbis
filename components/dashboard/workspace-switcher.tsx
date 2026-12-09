"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { switchActiveBusiness } from "@/app/dashboard/workspace-actions";

type WorkspaceOption = {
  id: string;
  name: string;
};

type WorkspaceSwitcherProps = {
  activeBusinessId: string;
  workspaces: WorkspaceOption[];
};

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
    <div className="workspace-switcher">
      <label className="sidebar-business-label" htmlFor="workspace-select">
        BUSINESS WORKSPACE
      </label>
      <select
        aria-label="Switch business workspace"
        disabled={isPending}
        id="workspace-select"
        onChange={(event) => handleChange(event.currentTarget.value)}
        value={selectedBusinessId}
      >
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name}
          </option>
        ))}
      </select>
      {errorMessage && (
        <p className="workspace-switcher-error" role="alert">
          {errorMessage}
        </p>
      )}
      <Link className="workspace-create-link" href="/dashboard/workspaces/new">
        + Create a business
      </Link>
    </div>
  );
}
