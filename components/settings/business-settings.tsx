"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  deleteBusinessWorkspaceAction,
  updateBusinessSettingsAction,
} from "@/app/dashboard/settings/actions";
import { replayWorkspaceTour } from "@/lib/onboarding-tour";
import type { BusinessSettingsResult } from "@/lib/validations/business";
import type { Database } from "@/types/database";

type BusinessRole = Database["public"]["Enums"]["business_role"];

type BusinessSettingsProps = {
  business: {
    id: string;
    name: string;
    description: string | null;
    industryName: string;
    createdAt: string;
  };
  role: BusinessRole;
  memberCount: number;
  enabledModules: {
    key: string;
    name: string;
    core: boolean;
  }[];
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const roleLabels: Record<BusinessRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export function BusinessSettings({
  business,
  role,
  memberCount,
  enabledModules,
}: BusinessSettingsProps) {
  const router = useRouter();
  const canEdit = role === "owner" || role === "admin";
  const canDelete = role === "owner";

  const [name, setName] = useState(business.name);
  const [description, setDescription] = useState(business.description ?? "");
  const [savedName, setSavedName] = useState(business.name);
  const [savedDescription, setSavedDescription] = useState(
    business.description ?? "",
  );
  const [isSaving, setIsSaving] = useState(false);
  const saveInProgress = useRef(false);
  const [saveResult, setSaveResult] = useState<BusinessSettingsResult | null>(
    null,
  );
  const [copiedId, setCopiedId] = useState(false);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [confirmationName, setConfirmationName] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteInProgress = useRef(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    setName(business.name);
    setDescription(business.description ?? "");
    setSavedName(business.name);
    setSavedDescription(business.description ?? "");
    setSaveResult(null);
    setIsDeleteOpen(false);
    setConfirmationName("");
    setDeleteError("");
  }, [business.id, business.name, business.description]);

  const hasChanges =
    name.trim() !== savedName.trim() ||
    description.trim() !== savedDescription.trim();

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saveInProgress.current) return;

    saveInProgress.current = true;
    setIsSaving(true);
    setSaveResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response = await updateBusinessSettingsAction(formData);
      setSaveResult(response);

      if (response.success) {
        setName(response.business.name);
        setDescription(response.business.description ?? "");
        setSavedName(response.business.name);
        setSavedDescription(response.business.description ?? "");
        router.refresh();
      }
    } catch (error) {
      setSaveResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't save your business settings. Please try again.",
      });
    } finally {
      saveInProgress.current = false;
      setIsSaving(false);
    }
  }

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(business.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      setCopiedId(false);
    }
  }

  async function handleDelete() {
    if (!canDelete || deleteInProgress.current) return;

    deleteInProgress.current = true;
    setIsDeleting(true);
    setDeleteError("");

    try {
      const response = await deleteBusinessWorkspaceAction(confirmationName);
      if (!response.success) {
        setDeleteError(
          response.message ??
            "We couldn't delete this workspace. Please try again.",
        );
        return;
      }

      router.replace(response.redirectTo ?? "/dashboard");
      router.refresh();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "We couldn't delete this workspace. Please try again.",
      );
    } finally {
      deleteInProgress.current = false;
      setIsDeleting(false);
    }
  }

  const fieldErrors =
    saveResult && !saveResult.success ? saveResult.fieldErrors : undefined;

  return (
    <section className="settings-page">
      <header className="module-manager-heading">
        <p className="overview-eyebrow">WORKSPACE</p>
        <h1>Business settings</h1>
        <p>
          Review workspace details, inspect active capabilities, and manage
          business configuration.
        </p>
      </header>

      <div className="settings-grid">
        <article className="settings-card">
          <div className="settings-card-header">
            <div>
              <h2>General settings</h2>
              <p>
                {canEdit
                  ? "Update your business name and description across Orbis."
                  : "View your business profile. Only owners and admins can edit these details."}
              </p>
            </div>
            {!canEdit && (
              <span className="settings-role-pill">Read only</span>
            )}
          </div>

          <form className="settings-form" onSubmit={handleSave}>
            <div className="form-field">
              <label htmlFor="settings-business-name">Business name</label>
              <input
                aria-describedby={
                  fieldErrors?.name ? "settings-name-error" : undefined
                }
                aria-invalid={Boolean(fieldErrors?.name)}
                disabled={!canEdit || isSaving}
                id="settings-business-name"
                maxLength={120}
                minLength={2}
                name="name"
                onChange={(event) => {
                  setName(event.currentTarget.value);
                  if (saveResult) setSaveResult(null);
                }}
                required
                value={name}
              />
              {fieldErrors?.name && (
                <span className="field-error" id="settings-name-error">
                  {fieldErrors.name}
                </span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="settings-business-description">Description</label>
              <textarea
                aria-describedby={
                  fieldErrors?.description
                    ? "settings-description-error"
                    : undefined
                }
                aria-invalid={Boolean(fieldErrors?.description)}
                disabled={!canEdit || isSaving}
                id="settings-business-description"
                maxLength={500}
                name="description"
                onChange={(event) => {
                  setDescription(event.currentTarget.value);
                  if (saveResult) setSaveResult(null);
                }}
                placeholder="Describe what this business does..."
                rows={3}
                value={description}
              />
              {fieldErrors?.description && (
                <span className="field-error" id="settings-description-error">
                  {fieldErrors.description}
                </span>
              )}
            </div>

            <dl className="settings-meta-list">
              <div>
                <dt>Industry</dt>
                <dd>{business.industryName}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{dateFormatter.format(new Date(business.createdAt))}</dd>
              </div>
              <div className="settings-meta-wide">
                <dt>Workspace ID</dt>
                <dd className="settings-id-row">
                  <code>{business.id}</code>
                  <button
                    className="settings-copy-button"
                    onClick={handleCopyId}
                    type="button"
                  >
                    {copiedId ? "Copied" : "Copy"}
                  </button>
                </dd>
              </div>
            </dl>

            {saveResult && !saveResult.success && saveResult.message && (
              <p className="customer-page-error" role="alert">
                {saveResult.message}
              </p>
            )}
            {saveResult?.success && (
              <p className="settings-success-notice" role="status">
                {saveResult.message}
              </p>
            )}

            {canEdit && (
              <div className="settings-form-actions">
                <button
                  className="customer-primary-button"
                  disabled={isSaving || !hasChanges}
                  type="submit"
                >
                  {isSaving ? "Saving..." : "Save changes"}
                </button>
              </div>
            )}
          </form>
        </article>

        <article className="settings-card">
          <div className="settings-card-header">
            <div>
              <h2>Workspace information</h2>
              <p>
                Membership summary, your permissions, and enabled modules for{" "}
                <strong>{savedName}</strong>.
              </p>
            </div>
            <span className={`settings-role-pill role-${role}`}>
              {roleLabels[role]}
            </span>
          </div>

          <dl className="settings-stats-grid">
            <div className="settings-stat-box">
              <dt>Your role</dt>
              <dd>{roleLabels[role]}</dd>
            </div>
            <div className="settings-stat-box">
              <dt>Total members</dt>
              <dd>
                {memberCount} {memberCount === 1 ? "member" : "members"}
              </dd>
            </div>
          </dl>

          <div className="settings-modules-block">
            <div className="settings-modules-header">
              <h3>Enabled modules ({enabledModules.length})</h3>
              {canEdit && (
                <Link className="settings-inline-link" href="/dashboard/modules">
                  Manage modules
                </Link>
              )}
            </div>
            <ul className="settings-module-list">
              {enabledModules.map((module) => (
                <li className="settings-module-chip" key={module.key}>
                  <span>{module.name}</span>
                  {module.core && <small>Core</small>}
                </li>
              ))}
            </ul>
          </div>
        </article>
      </div>

      <article className="settings-card">
        <div className="settings-card-header">
          <div>
            <h2>Workspace tour &amp; help</h2>
            <p>
              Take a guided walkthrough of the features and navigation enabled
              for <strong>{savedName}</strong>.
            </p>
          </div>
          <button
            className="customer-secondary-button"
            onClick={() => {
              replayWorkspaceTour(business.id);
              router.push("/dashboard");
            }}
            type="button"
          >
            Replay workspace tour
          </button>
        </div>
      </article>

      <article className="settings-card settings-danger-card">
        <div className="settings-card-header">
          <div>
            <h2>Danger zone</h2>
            <p>
              Permanently delete <strong>{savedName}</strong> and all associated
              customers, products, inventory history, orders, and insights. This
              action cannot be undone.
            </p>
          </div>
          {canDelete ? (
            <button
              className="customer-danger-button"
              onClick={() => {
                setConfirmationName("");
                setDeleteError("");
                setIsDeleteOpen(true);
              }}
              type="button"
            >
              Delete workspace
            </button>
          ) : (
            <span className="settings-role-pill">Owner only</span>
          )}
        </div>
        {!canDelete && (
          <p className="settings-muted-note">
            Only the business owner can delete a workspace. Contact the owner if
            this workspace is no longer needed.
          </p>
        )}
      </article>

      {isDeleteOpen && canDelete && (
        <div
          className="customer-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isDeleting) {
              setIsDeleteOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="delete-workspace-title"
            aria-modal="true"
            className="customer-dialog"
            role="dialog"
          >
            <div className="customer-dialog-heading">
              <div>
                <p className="overview-eyebrow">DANGER ZONE</p>
                <h2 id="delete-workspace-title">Delete workspace?</h2>
              </div>
              <button
                aria-label="Close dialog"
                className="customer-dialog-close"
                disabled={isDeleting}
                onClick={() => setIsDeleteOpen(false)}
                type="button"
              >
                ×
              </button>
            </div>

            <div className="customer-delete-content">
              <p>
                This will permanently delete <strong>{savedName}</strong> and
                remove all its customers, products, inventory movements, orders,
                and insight reports.
              </p>

              <div className="form-field">
                <label htmlFor="confirm-workspace-name">
                  Type <strong>{savedName}</strong> to confirm
                </label>
                <input
                  autoComplete="off"
                  disabled={isDeleting}
                  id="confirm-workspace-name"
                  onChange={(event) => {
                    setConfirmationName(event.currentTarget.value);
                    if (deleteError) setDeleteError("");
                  }}
                  placeholder={savedName}
                  value={confirmationName}
                />
              </div>

              {deleteError && (
                <p className="customer-page-error" role="alert">
                  {deleteError}
                </p>
              )}

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isDeleting}
                  onClick={() => setIsDeleteOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-danger-button"
                  disabled={isDeleting || confirmationName !== savedName}
                  onClick={handleDelete}
                  type="button"
                >
                  {isDeleting ? "Deleting..." : "Delete workspace"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
