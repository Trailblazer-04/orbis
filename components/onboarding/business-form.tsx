"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createBusinessAction } from "@/app/onboarding/actions";
import {
  businessTypes,
  type BusinessOnboardingResult,
} from "@/lib/validations/business";

const businessTypeLabels: Record<(typeof businessTypes)[number], string> = {
  retail: "Retail",
  restaurant: "Restaurant or food service",
  services: "Services",
  other: "Other",
};

export function BusinessForm({
  submitLabel = "Continue",
}: {
  submitLabel?: string;
}) {
  const router = useRouter();
  const submissionInProgress = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<BusinessOnboardingResult | null>(null);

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
        <label htmlFor="businessType">Business type</label>
        <select
          aria-describedby={
            result?.fieldErrors?.businessType
              ? "business-type-error"
              : undefined
          }
          aria-invalid={Boolean(result?.fieldErrors?.businessType)}
          defaultValue=""
          id="businessType"
          name="businessType"
          required
        >
          <option disabled value="">
            Select a type
          </option>
          {businessTypes.map((businessType) => (
            <option key={businessType} value={businessType}>
              {businessTypeLabels[businessType]}
            </option>
          ))}
        </select>
        {result?.fieldErrors?.businessType && (
          <span className="field-error" id="business-type-error">
            {result.fieldErrors.businessType}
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
        disabled={isSubmitting}
        type="submit"
      >
        {isSubmitting ? "Creating your business..." : submitLabel}
      </button>
    </form>
  );
}
