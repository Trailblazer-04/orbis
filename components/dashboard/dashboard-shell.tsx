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

const navigationItems: {
  href: string;
  label: string;
  icon: DashboardIconName;
}[] = [
  { href: "/dashboard", label: "Overview", icon: "overview" },
  { href: "/dashboard/customers", label: "Customers", icon: "customers" },
  { href: "/dashboard/products", label: "Products", icon: "products" },
  { href: "/dashboard/inventory", label: "Inventory", icon: "inventory" },
  { href: "/dashboard/orders", label: "Orders", icon: "orders" },
  { href: "/dashboard/insights", label: "Insights & Actions", icon: "insights" },
  {
    href: "/dashboard/command-center",
    label: "AI Command Center",
    icon: "command-center",
  },
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
];

type DashboardShellProps = {
  activeBusinessId: string;
  businessName: string;
  userName: string;
  workspaces: { id: string; name: string }[];
  children: ReactNode;
};

export function DashboardShell({
  activeBusinessId,
  businessName,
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
          {navigationItems.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === item.href
                : pathname.startsWith(item.href);

            return (
              <Link
                aria-current={isActive ? "page" : undefined}
                className={`dashboard-nav-link${isActive ? " is-active" : ""}`}
                href={item.href}
                key={item.href}
                onClick={() => setIsSidebarOpen(false)}
              >
                <DashboardIcon
                  className="dashboard-nav-icon"
                  name={item.icon}
                />
                <span>{item.label}</span>
                {item.icon === "command-center" && (
                  <span className="nav-ai-tag">AI</span>
                )}
              </Link>
            );
          })}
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
    </div>
  );
}
