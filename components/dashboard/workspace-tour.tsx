"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildWorkspaceTourSteps,
  completeWorkspaceTour,
  isWorkspaceTourPending,
} from "@/lib/onboarding-tour";
import type { DisplayModuleDefinition } from "@/lib/modules/registry";

type WorkspaceTourProps = {
  activeBusinessId: string;
  businessName: string;
  canManageModules: boolean;
  industryKey: string;
  modules: readonly DisplayModuleDefinition[];
  onSetSidebarOpen: (open: boolean) => void;
};

type SpotlightRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export function WorkspaceTour({
  activeBusinessId,
  businessName,
  canManageModules,
  industryKey,
  modules,
  onSetSidebarOpen,
}: WorkspaceTourProps) {
  const steps = useMemo(
    () =>
      buildWorkspaceTourSteps({
        businessName,
        industryKey,
        modules,
        canManageModules,
      }),
    [businessName, industryKey, modules, canManageModules],
  );

  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });

  const currentStep = steps[stepIndex] ?? steps[0];

  const finishTour = useCallback(() => {
    completeWorkspaceTour(activeBusinessId);
    setIsOpen(false);
    setStepIndex(0);
    setRect(null);
    onSetSidebarOpen(false);
  }, [activeBusinessId, onSetSidebarOpen]);

  // Check on mount / workspace change whether a newly created workspace tour is pending
  useEffect(() => {
    if (isWorkspaceTourPending(activeBusinessId)) {
      setStepIndex(0);
      setIsOpen(true);
    } else {
      setIsOpen(false);
      setRect(null);
    }
  }, [activeBusinessId]);

  // Listen for explicit replay events triggered from Settings
  useEffect(() => {
    function handleReplay(event: Event) {
      const custom = event as CustomEvent<{ businessId?: string }>;
      if (
        !custom.detail?.businessId ||
        custom.detail.businessId === activeBusinessId
      ) {
        setStepIndex(0);
        setIsOpen(true);
      }
    }
    window.addEventListener("orbis:start-workspace-tour", handleReplay);
    return () =>
      window.removeEventListener("orbis:start-workspace-tour", handleReplay);
  }, [activeBusinessId]);

  // Measure target element whenever step changes or window resizes
  useEffect(() => {
    if (!isOpen || !currentStep) return;

    function updatePosition() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ width: vw, height: vh });

      if (!currentStep.targetSelector) {
        setRect(null);
        return;
      }

      if (currentStep.requiresSidebar && vw < 1024) {
        onSetSidebarOpen(true);
      } else if (!currentStep.requiresSidebar && vw < 1024) {
        onSetSidebarOpen(false);
      }

      const el = document.querySelector<HTMLElement>(currentStep.targetSelector);
      if (!el) {
        setRect(null);
        return;
      }

      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) {
        setRect(null);
        return;
      }

      const pad = 6;
      setRect({
        top: Math.max(4, box.top - pad),
        left: Math.max(4, box.left - pad),
        width: box.width + pad * 2,
        height: box.height + pad * 2,
      });
    }

    const timer = window.setTimeout(updatePosition, 80);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, currentStep, onSetSidebarOpen]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        finishTour();
      } else if (event.key === "ArrowRight") {
        if (stepIndex < steps.length - 1) {
          setStepIndex((i) => i + 1);
        } else {
          finishTour();
        }
      } else if (event.key === "ArrowLeft" && stepIndex > 0) {
        setStepIndex((i) => i - 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, stepIndex, steps.length, finishTour]);

  if (!isOpen || !currentStep) {
    return null;
  }

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / steps.length) * 100);

  // Compute responsive tooltip position
  const tooltipStyle: React.CSSProperties = (() => {
    if (!rect || viewport.width < 760) {
      return {};
    }
    const cardWidth = 360;
    const cardHeight = 230;
    const gap = 16;

    // Prefer placing to the right of sidebar items on desktop
    if (rect.left + rect.width + gap + cardWidth <= viewport.width - 16) {
      const clampedTop = Math.min(
        Math.max(16, rect.top),
        viewport.height - cardHeight - 16,
      );
      return {
        position: "fixed",
        top: clampedTop,
        left: rect.left + rect.width + gap,
      };
    }

    // Fallback: below or above
    const top =
      rect.top + rect.height + gap + cardHeight <= viewport.height - 16
        ? rect.top + rect.height + gap
        : Math.max(16, rect.top - cardHeight - gap);
    const left = Math.min(
      Math.max(16, rect.left),
      viewport.width - cardWidth - 16,
    );
    return {
      position: "fixed",
      top,
      left,
    };
  })();

  return (
    <div
      aria-labelledby="workspace-tour-title"
      aria-modal="true"
      className="tour-overlay"
      role="dialog"
    >
      {rect ? (
        <div
          aria-hidden="true"
          className="tour-spotlight"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        />
      ) : (
        <div aria-hidden="true" className="tour-backdrop" />
      )}

      <div
        className={`tour-card${!rect || viewport.width < 760 ? " is-centered" : ""}`}
        style={tooltipStyle}
      >
        <div className="tour-card-top">
          <span className="tour-badge">{currentStep.badge ?? "Guide"}</span>
          <span className="tour-counter">
            Step {stepIndex + 1} of {steps.length}
          </span>
        </div>

        <div className="tour-progress-track" aria-hidden="true">
          <div
            className="tour-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <h2 className="tour-title" id="workspace-tour-title">
          {currentStep.title}
        </h2>
        <p className="tour-description">{currentStep.description}</p>

        <div className="tour-actions">
          <button
            className="tour-skip-btn"
            onClick={finishTour}
            type="button"
          >
            {isLast ? "Close" : "Skip tour"}
          </button>

          <div className="tour-nav-btns">
            {!isFirst && (
              <button
                className="customer-secondary-button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                type="button"
              >
                Back
              </button>
            )}
            <button
              className="customer-primary-button"
              onClick={() => {
                if (isLast) {
                  finishTour();
                } else {
                  setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                }
              }}
              type="button"
            >
              {isFirst ? "Start tour" : isLast ? "Finish" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
