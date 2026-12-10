"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/auth/logout-button";
import {
  DashboardIcon,
  type DashboardIconName,
} from "@/components/dashboard/dashboard-icon";
import { WorkspaceSwitcher } from "@/components/dashboard/workspace-switcher";
import { WorkspaceTour } from "@/components/dashboard/workspace-tour";
import type { DisplayModuleDefinition } from "@/lib/modules/registry";

type DashboardShellProps = {
  activeBusinessId: string;
  businessName: string;
  canManageModules: boolean;
  industryKey: string;
  modules: readonly DisplayModuleDefinition[];
  userName: string;
  workspaces: { id: string; name: string; role: "owner" | "admin" | "member" }[];
  children: ReactNode;
};

export function DashboardShell({
  activeBusinessId,
  businessName,
  canManageModules,
  industryKey,
  modules,
  userName,
  workspaces,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const initials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <div className="dashboard-app-shell">
      <aside
        className={`dashboard-sidebar${isSidebarOpen ? " is-open" : ""}`}
        id="dashboard-navigation"
      >
        <Link
          className="dashboard-brand"
          href="/dashboard"
          onClick={() => setIsSidebarOpen(false)}
        >
          <span className="dashboard-brand-mark" aria-hidden="true">
            ◉
          </span>
          <span>Orbis</span>
        </Link>

        <WorkspaceSwitcher
          activeBusinessId={activeBusinessId}
          workspaces={workspaces}
        />
        <nav aria-label="Main navigation" className="dashboard-nav">
          {modules.map((item) => {
            const isActive =
              item.route === "/dashboard"
                ? pathname === item.route
                : pathname.startsWith(item.route);

            return (
              <Link
                aria-current={isActive ? "page" : undefined}
                className={`dashboard-nav-link${isActive ? " is-active" : ""}`}
                data-tour={`nav-${item.key}`}
                href={item.route}
                key={item.key}
                onClick={() => setIsSidebarOpen(false)}
              >
                <DashboardIcon
                  className="dashboard-nav-icon"
                  name={item.icon}
                />
                <span>{item.name}</span>
                {item.icon === "command-center" && (
                  <span className="nav-ai-tag">AI</span>
                )}
              </Link>
            );
          })}
          {canManageModules && (
            <Link
              aria-current={
                pathname.startsWith("/dashboard/modules") ? "page" : undefined
              }
              className={`dashboard-nav-link${pathname.startsWith("/dashboard/modules") ? " is-active" : ""}`}
              href="/dashboard/modules"
              onClick={() => setIsSidebarOpen(false)}
            >
              <DashboardIcon
                className="dashboard-nav-icon"
                name="settings"
              />
              <span>Manage modules</span>
            </Link>
          )}
          <Link
            aria-current={
              pathname.startsWith("/dashboard/team") ? "page" : undefined
            }
            className={`dashboard-nav-link${pathname.startsWith("/dashboard/team") ? " is-active" : ""}`}
            data-tour="nav-team"
            href="/dashboard/team"
            onClick={() => setIsSidebarOpen(false)}
          >
            <DashboardIcon
              className="dashboard-nav-icon"
              name="team"
            />
            <span>Team</span>
          </Link>
          <Link
            aria-current={
              pathname.startsWith("/dashboard/settings") ? "page" : undefined
            }
            className={`dashboard-nav-link${pathname.startsWith("/dashboard/settings") ? " is-active" : ""}`}
            data-tour="nav-settings"
            href="/dashboard/settings"
            onClick={() => setIsSidebarOpen(false)}
          >
            <DashboardIcon
              className="dashboard-nav-icon"
              name="settings"
            />
            <span>Settings</span>
          </Link>
        </nav>

        <div className="dashboard-sidebar-footer">
          <div className="sidebar-account">
            <span className="user-avatar sidebar-avatar">
              {initials || "U"}
            </span>
            <span className="sidebar-account-copy">
              <strong>{userName}</strong>
              <small>Orbis account</small>
            </span>
          </div>
          <LogoutButton variant="sidebar" />
        </div>
      </aside>

      {isSidebarOpen && (
        <button
          aria-label="Close navigation"
          className="dashboard-sidebar-backdrop"
          onClick={() => setIsSidebarOpen(false)}
          type="button"
        />
      )}

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-start">
            <button
              aria-controls="dashboard-navigation"
              aria-expanded={isSidebarOpen}
              aria-label="Open navigation"
              className="dashboard-menu-toggle"
              onClick={() => setIsSidebarOpen((open) => !open)}
              type="button"
            >
              <span />
              <span />
              <span />
            </button>
            <div className="topbar-business">
              <span>BUSINESS</span>
              <strong>{businessName}</strong>
            </div>
          </div>

          <div className="topbar-profile">
            <span className="user-avatar">{initials || "U"}</span>
            <span className="topbar-welcome">Welcome, {userName}</span>
          </div>
        </header>

        <main className="dashboard-main-content">{children}</main>
      </div>

      <WorkspaceTour
        activeBusinessId={activeBusinessId}
        businessName={businessName}
        canManageModules={canManageModules}
        industryKey={industryKey}
        modules={modules}
        onSetSidebarOpen={setIsSidebarOpen}
      />
    </div>
  );
}
