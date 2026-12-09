"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setBusinessModuleEnabledAction } from "@/app/dashboard/modules/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import type { ModuleDefinition } from "@/lib/modules/registry";

type ModuleManagerItem = ModuleDefinition & {
  enabled: boolean;
  enabledByDefault: boolean;
};

export function ModuleManager({
  canManage,
  modules,
}: {
  canManage: boolean;
  modules: ModuleManagerItem[];
}) {
  const router = useRouter();
  const [pendingModule, setPendingModule] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function changeModule(module: ModuleManagerItem, enabled: boolean) {
    if (!canManage || pendingModule) {
      return;
    }

    setPendingModule(module.key);
    setMessage("");
    try {
      const result = await setBusinessModuleEnabledAction(module.key, enabled);
      setMessage(
        result.message ??
          (result.success
            ? "Module settings updated."
            : "We couldn't update this module."),
      );
      if (result.success) {
        router.refresh();
      }
    } catch {
      setMessage("We couldn't update this module. Please try again.");
    } finally {
      setPendingModule(null);
    }
  }

  if (!modules.length) {
    return (
      <p className="module-manager-empty">
        No implemented modules are currently available for this industry.
      </p>
    );
  }

  return (
    <>
      {!canManage && (
        <p className="module-manager-notice">
          Only business owners and admins can change module settings.
        </p>
      )}
      <div className="module-manager-grid">
        {modules.map((module) => {
          const requirementsMet = module.availabilityRequirements.every(
            (key) =>
              modules.some(
                (candidate) => candidate.key === key && candidate.enabled,
              ),
          );
          const enabledDependents = modules.filter(
            (candidate) => {
              const requirements: readonly string[] =
                candidate.availabilityRequirements;
              return candidate.enabled && requirements.includes(module.key);
            },
          );
          const hasEnabledDependents =
            module.enabled && enabledDependents.length > 0;
          const isPending = pendingModule === module.key;

          return (
            <article className="module-manager-card" key={module.key}>
              <div className="module-manager-card-heading">
                <span className="module-manager-icon">
                  <DashboardIcon name={module.icon} />
                </span>
                <div>
                  <h2>{module.name}</h2>
                  <p>{module.description}</p>
                </div>
              </div>
              <div className="module-manager-card-footer">
                <span>
                  {module.core
                    ? "Required core module"
                    : module.enabledByDefault
                      ? "Included by this industry template"
                      : "Optional module"}
                </span>
                <label className="module-toggle">
                  <span>
                    {isPending
                      ? "Saving..."
                      : module.enabled
                        ? "Enabled"
                        : "Disabled"}
                  </span>
                  <input
                    aria-label={
                      `${module.enabled ? "Disable" : "Enable"} ${module.name}`
                    }
                    checked={module.enabled}
                    disabled={
                      !canManage ||
                      pendingModule !== null ||
                      module.core ||
                      (!module.enabled && !requirementsMet) ||
                      hasEnabledDependents
                    }
                    onChange={(event) =>
                      void changeModule(module, event.target.checked)
                    }
                    type="checkbox"
                  />
                </label>
              </div>
              {!requirementsMet && (
                <p className="module-manager-requirement">
                  Enable required modules before enabling this one.
                </p>
              )}
              {hasEnabledDependents && (
                <p className="module-manager-requirement">
                  Disable {enabledDependents.map((item) => item.name).join(" and ")}{" "}
                  first.
                </p>
              )}
            </article>
          );
        })}
      </div>
      {message && (
        <p aria-live="polite" className="module-manager-message">
          {message}
        </p>
      )}
    </>
  );
}
