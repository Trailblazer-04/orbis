"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createBusinessAction } from "@/app/onboarding/actions";
import { markWorkspaceTourPending } from "@/lib/onboarding-tour";
import type { BusinessOnboardingResult } from "@/lib/validations/business";

export function BusinessForm({
  submitLabel = "Continue",
  industryTemplates,
}: {
  submitLabel?: string;
  industryTemplates: {
    industry_key: string;
    name: string;
    description: string;
  }[];
}) {
  const router = useRouter();
  const submissionInProgress = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<BusinessOnboardingResult | null>(null);
  const [selectedIndustryKey, setSelectedIndustryKey] = useState("");
  const orderedIndustryTemplates = [...industryTemplates].sort((a, b) => {
    if (a.industry_key === "other" && b.industry_key !== "other") return 1;
    if (b.industry_key === "other" && a.industry_key !== "other") return -1;
    return a.name.localeCompare(b.name);
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) {
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const response = await createBusinessAction(
        new FormData(event.currentTarget),
      );

      if (response.success) {
        if (response.businessId) {
          markWorkspaceTourPending(response.businessId);
        }
        router.replace("/dashboard");
        router.refresh();
        return;
      }

      setResult(response);
    } catch (error) {
      setResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't create your business. Please try again.",
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form className="onboarding-form" onSubmit={handleSubmit}>
      <div className="form-field">
        <label htmlFor="businessName">Business name</label>
        <input
          aria-describedby={
            result?.fieldErrors?.name ? "business-name-error" : undefined
          }
          aria-invalid={Boolean(result?.fieldErrors?.name)}
          autoComplete="organization"
          id="businessName"
          maxLength={120}
          minLength={2}
          name="name"
          placeholder="e.g. Northstar Market"
          required
        />
        {result?.fieldErrors?.name && (
          <span className="field-error" id="business-name-error">
            {result.fieldErrors.name}
          </span>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="industryKey">Industry</label>
        {industryTemplates.length === 0 && (
          <span className="field-error" role="alert">
            Industry templates are unavailable. Apply the latest Supabase
            migration, then reload this page.
          </span>
        )}
        <select
          aria-describedby={
            result?.fieldErrors?.industryKey
              ? "industry-key-error"
              : undefined
          }
          aria-invalid={Boolean(result?.fieldErrors?.industryKey)}
          defaultValue=""
          id="industryKey"
          name="industryKey"
          onChange={(event) => setSelectedIndustryKey(event.target.value)}
          required
          disabled={industryTemplates.length === 0}
        >
          <option disabled value="">
            Select an industry
          </option>
          {orderedIndustryTemplates.map((template) => (
            <option key={template.industry_key} value={template.industry_key}>
              {template.name}
            </option>
          ))}
        </select>
        {result?.fieldErrors?.industryKey ? (
          <span className="field-error" id="industry-key-error">
            {result.fieldErrors.industryKey}
          </span>
        ) : (
          <span className="field-help">
            {industryTemplates.find(
              (template) => template.industry_key === selectedIndustryKey,
            )?.description ?? "Your selection suggests a starting set of modules."}
          </span>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="description">Description</label>
        <textarea
          aria-describedby={
            result?.fieldErrors?.description
              ? "description-error"
              : "description-help"
          }
          aria-invalid={Boolean(result?.fieldErrors?.description)}
          id="description"
          maxLength={500}
          name="description"
          placeholder="What does your business do?"
          rows={4}
        />
        {result?.fieldErrors?.description ? (
          <span className="field-error" id="description-error">
            {result.fieldErrors.description}
          </span>
        ) : (
          <span className="field-help" id="description-help">
            Optional, up to 500 characters.
          </span>
        )}
      </div>

      {result?.message && (
        <p className="auth-message" role="alert">
          {result.message}
        </p>
      )}

      <button
        className="auth-submit"
        disabled={isSubmitting || industryTemplates.length === 0}
        type="submit"
      >
        {industryTemplates.length === 0
          ? "Industries unavailable"
          : isSubmitting
            ? "Creating your business..."
            : submitLabel}
      </button>
    </form>
  );
}
