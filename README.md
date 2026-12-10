# Orbis

**AI-Powered, Multi-Industry Business Operations & Management Platform**

Orbis is a full-stack, multi-tenant SaaS platform built with Next.js 16, React 19, TypeScript, and Supabase. Instead of forcing every business into a generic retail dashboard, Orbis adapts its workspace modules, database workflows, analytics, and AI intelligence to the specific industry selected during onboarding—supporting **Retail**, **Restaurant / Food Service**, **Services**, **Consulting**, **Marketing & Creative Agencies**, **Manufacturing**, **E-commerce**, and **Other**.

---

## Table of Contents

- [1. Overview](#1-overview)
- [2. Problem Statement & Motivation](#2-problem-statement--motivation)
- [3. Vision & Key Objectives](#3-vision--key-objectives)
- [4. Major Features & Capabilities](#4-major-features--capabilities)
- [5. Industry-Specific Functionality](#5-industry-specific-functionality)
- [6. AI Command Center & Insights Engine](#6-ai-command-center--insights-engine)
- [7. Core Modules](#7-core-modules)
- [8. Multi-Workspace Architecture & Role-Based Access Control](#8-multi-workspace-architecture--role-based-access-control)
- [9. Technology Stack](#9-technology-stack)
- [10. System Architecture & Key Workflows](#10-system-architecture--key-workflows)
- [11. Database Architecture](#11-database-architecture)
- [12. Authentication & Authorization Flow](#12-authentication--authorization-flow)
- [13. API Routes, Server Actions & Integrations](#13-api-routes-server-actions--integrations)
- [14. Razorpay Payment Integration & Webhook Handling](#14-razorpay-payment-integration--webhook-handling)
- [15. Supabase Integration](#15-supabase-integration)
- [16. Project Folder Structure](#16-project-folder-structure)
- [17. Installation & Local Development](#17-installation--local-development)
- [18. Environment Variables](#18-environment-variables)
- [19. Database Setup & Migrations](#19-database-setup--migrations)
- [20. Deployment on Vercel](#20-deployment-on-vercel)
- [21. Security Considerations & Error Handling](#21-security-considerations--error-handling)
- [22. Screenshots](#22-screenshots)
- [23. Future Improvements & Known Limitations](#23-future-improvements--known-limitations)
- [24. Conclusion](#24-conclusion)

---

## 1. Overview

Orbis unifies daily business operations, team collaboration, financial tracking, and AI-assisted decision-making under a single multi-workspace architecture. A single authenticated user can own one business, join several others as an admin or member, and switch between workspaces seamlessly via a persistent active-workspace cookie (`orbis-active-business`).

Key architectural highlights:

- **Industry-Adaptive Workspaces:** Selecting an industry configures the workspace's enabled modules in `business_modules`, tailoring navigation, forms, KPIs, and AI context without duplicating core infrastructure.
- **Strict Tenant Isolation:** Every table enforces business-level isolation via Supabase Row Level Security (RLS), membership checks, and server-side workspace resolution (`getActiveBusinessContext`).
- **Dual-Provider AI Layer:** Combines deterministic PostgreSQL-computed insight reports (`generate_business_insight_report`) with LLM-powered prioritization and natural-language Q&A via Google Gemini (`gemini-3.5-flash-lite`) and Groq (`openai/gpt-oss-120b`) fallback.
- **End-to-End E-commerce & Payments:** Includes public storefronts (`/store/[slug]`), cart & checkout RPCs, Razorpay checkout + HMAC-SHA256 webhook verification, and a built-in Sandbox gateway for testing.

---

## 2. Problem Statement & Motivation

Small and mid-sized businesses rarely fit into a single operational template. A restaurant needs table layouts, kitchen order queues, and recipe-based ingredient deduction; a consulting firm needs client engagements, task ownership, and multi-invoice tracking; a manufacturer needs Bills of Materials (BOM), production runs, quality control, and procurement; and an agency needs campaigns, creative deliverables, and client approval links.

Using separate tools for each function creates fragmented data, inconsistent permissions, and high subscription overhead. Conversely, generic "all-in-one" CRMs overwhelm non-technical teams with irrelevant modules (such as showing retail inventory to a service provider).

Orbis solves this by providing a **shared multi-tenant core** (authentication, workspaces, RBAC, customers, orders, inventory movements, payments, AI) paired with **industry-specific operational modules** that activate automatically based on the business type.

---

## 3. Vision & Key Objectives

- **Adaptive by Default:** Automatically provision the right operational modules, terminology, and dashboards for each industry without manual configuration.
- **Single Source of Truth:** Connect customers, orders, inventory, payments, tasks, and analytics in one relational PostgreSQL schema so downstream actions (such as order fulfillment or recipe deduction) update stock and revenue consistently.
- **Actionable AI Grounded in Real Data:** Eliminate hallucinated metrics by computing structured evidence inside PostgreSQL RPCs and constraining LLM prompts to verified workspace facts.
- **Enterprise-Grade Multi-Tenancy:** Support users belonging to multiple businesses with distinct roles (`owner`, `admin`, `member`) enforced at both the Next.js server layer and PostgreSQL RLS layer.

---

## 4. Major Features & Capabilities

- **Public Marketing Landing Page (`/`):** Dark SaaS landing experience highlighting supported industries, interactive previews, and authentication entry points.
- **Flexible Onboarding (`/onboarding`) & Invitations (`/invite`):** New users can create a business, accept a pending workspace invitation, or do both under one account. Newly created workspaces launch an industry-adapted interactive onboarding tour (`lib/onboarding-tour.ts`).
- **Multi-Workspace Switching (`/dashboard/workspaces/new`):** Switch between owned and joined workspaces from the sidebar; displays the user's role per workspace.
- **Business Settings & Danger Zone (`/dashboard/settings`):** View/edit business profile (owners/admins), inspect enabled modules and member counts, and perform owner-only workspace deletion with exact-name confirmation.
- **Team & Member Management (`/dashboard/team`):** Invite members by email, manage pending invitations, promote/demote roles (`admin` / `member`), and remove members while protecting the owner from accidental self-removal.
- **INR-First Currency Support:** Default currency configured to `INR` (`₹`) across storefront, orders, invoices, and reporting RPCs.

### Landing Page, Onboarding & Guided Tour

![Orbis Landing Page](docs/screenshots/landing-page.png)

![Orbis Flexible Onboarding](docs/screenshots/onboarding.png)

![Orbis Interactive Workspace Tour](docs/screenshots/workspace-tour.png)

---

## 5. Industry-Specific Functionality

Orbis tailors enabled modules, routes, and UI workflows per industry:

| Industry | Enabled Operational Modules & Routes | Key Workflows |
| :--- | :--- | :--- |
| **Retail** | `overview`, `customers`, `products`, `inventory`, `orders`, `insights`, `command-center` | Product catalog, SKU stock tracking, low-stock alerts, POS/manual orders, sales trends, and stock movement history. |
| **Restaurant / Food Service** | `overview`, `customers`, `products` (Menu Items / Ingredients / Prepared Components), `inventory` (Kitchen Stock), `bom` (Recipes), `procurement`, `orders` (Unified Customer & Kitchen Orders), `tables`, `restaurant-services`, `restaurant-analytics`, `insights`, `command-center` | Dine-in, takeaway, and delivery service channels; floor table layout, walk-ins, and reservation conflict prevention; unified order-to-kitchen status flow; BOM recipe-based ingredient stock deduction on order completion. |
| **Services** | `overview`, `customers`, `services`, `appointments`, `insights`, `command-center` | Service catalog (pricing & duration), employee-assigned appointment booking, database-level double-booking prevention, customer appointment history. Retail modules (`products`, `inventory`, `orders`) are excluded. |
| **Consulting** | `overview`, `customers`, `engagements`, `tasks`, `invoices`, `insights`, `command-center` | Client management, engagement objectives & deadlines, project task breakdown with member status updates/notes, multiple invoices per engagement with partial/full payment tracking. |
| **Marketing & Creative Agencies** | `overview`, `customers`, `campaigns`, `campaign-tasks`, `deliverables`, `content-calendar`, `campaign-analytics`, `insights`, `command-center` | B2B client accounts, multi-channel campaigns & budgets, creative deliverables with file uploads/links, revision history, token-based external client review & approval (`/review`), content scheduling calendar, and channel ROAS/spend analytics. |
| **Manufacturing** | `overview`, `products`, `inventory`, `bom`, `production`, `quality-control`, `procurement`, `production-costing`, `workforce-machines`, `insights`, `command-center` | Multi-level raw material BOMs, production orders consuming raw materials and adding finished goods, QC inspections (accepted vs. rejected/rework quantities), supplier POs, material/labor/overhead costing, operator & machine scheduling. |
| **E-commerce** | `overview`, `customers`, `products`, `inventory`, `orders`, `storefront`, `fulfillment`, `returns`, `payments`, `ecommerce-analytics`, `insights`, `command-center` | Public storefront (`/store/[slug]`), cart & stock-validated checkout, Razorpay & Sandbox payments, carrier/shipment tracking, return requests with restocking & refunds, and store LTV/conversion analytics. |
| **Other** | Core workspace (`overview`, `customers`, `products`, `inventory`, `orders`, `insights`, `command-center`, plus configurable modules) | General business operations with flexible module management (`/dashboard/modules`). |

### Industry Workspace Dashboards

**Retail**
![Orbis Retail Dashboard](docs/screenshots/retail-dashboard.png)

**Restaurant / Food Service**
![Orbis Restaurant Dashboard](docs/screenshots/restaurant-dashboard.png)

**Services**
![Orbis Services Dashboard](docs/screenshots/services-dashboard.png)

**Consulting**
![Orbis Consulting Dashboard](docs/screenshots/consulting-dashboard.png)

**Marketing & Creative Agencies**
![Orbis Marketing & Creative Agencies Dashboard](docs/screenshots/marketing-agency-dashboard.png)

**Manufacturing**
![Orbis Manufacturing Dashboard](docs/screenshots/manufacturing-dashboard.png)

**E-commerce**
![Orbis E-commerce Dashboard](docs/screenshots/ecommerce-dashboard.png)

---

## 6. AI Command Center & Insights Engine

Orbis separates **fact computation** from **language generation** so AI outputs remain grounded in live workspace data.

### 6.1 AI Command Center (`/dashboard/command-center`)

- **Context Filtering (`app/dashboard/command-center/actions.ts`):** `askBusinessAssistant` resolves the active workspace via `getActiveBusinessContext("command-center")`, validates input with Zod (`question` 2–1,200 chars, up to 10 `history` turns), and calls `filterAssistantContext` to strip any metrics belonging to disabled modules before sending context to an LLM.
- **Industry-Aware Context:** Dynamically includes service/appointment, consulting, agency, manufacturing, restaurant, or e-commerce summaries depending on enabled modules.
- **Prompt Injection Defense (`lib/assistant/provider.ts`):** System instructions explicitly treat both business JSON context and user messages as untrusted data, prohibit inventing figures, and enforce distinguishing *ordered revenue* from *collected revenue*.

![Orbis AI Command Center](docs/screenshots/ai-command-center.png)

### 6.2 Dual-Provider LLM Integration & Fallback Mechanism

Implemented in `lib/assistant/provider.ts`:

1. **Primary Provider — Google Gemini:**
   - Model: `gemini-3.5-flash-lite`
   - Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent`
   - Auth header: `x-goog-api-key` (`GEMINI_API_KEY`)
   - Config: `temperature: 0.2`, `maxOutputTokens: 700`, `AbortSignal.timeout(18_000)`
2. **Fallback Provider — Groq:**
   - Model: `openai/gpt-oss-120b`
   - Endpoint: `https://api.groq.com/openai/v1/chat/completions`
   - Auth header: `Authorization: Bearer <GROQ_API_KEY>`
   - Config: `temperature: 0.2`, `max_tokens: 700`, `AbortSignal.timeout(18_000)`
3. **Failure Handling:** If Gemini is unconfigured or fails (HTTP 401/403/402/429/404/5xx, timeout, network error, or invalid schema), `getAssistantAnswer` automatically falls back to Groq. If both fail, sanitized failure reasons are returned without leaking API keys or internal stack traces.

### 6.3 Insights & Actions (`/dashboard/insights`)

- **Evidence Generation:** The PostgreSQL RPC `generate_business_insight_report(p_business_id)` computes structured insights and recommended actions directly from live database tables, validated in TypeScript via `generatedReportSchema` (`lib/insights/report.ts`).
- **AI Prioritization:** `prioritizeInsightReport` passes computed insight summaries to `getAssistantAnswer`, asking for a JSON `priorityOrder` array; if AI is unavailable or returns invalid JSON, Orbis falls back cleanly to `"rules"`-based priority ordering.
- **Action Approval Workflow:** Owners and admins can trigger report generation (`generateBusinessInsights`), while only `owner` members can approve or reject suggested actions.
- **Automated Daily Generation:** `POST /api/cron/business-insights` iterates enabled `insights` modules and generates once-daily reports per business.

![Orbis Insights & Actions](docs/screenshots/insights.png)

---

## 7. Core Modules

- **Overview (`/dashboard`):** Live KPI cards, deterministic 6-month `SalesOverviewChart`, low-stock/out-of-stock alerts (`lib/inventory-alerts.ts`), and recent activity.
- **Customers (`/dashboard/customers`):** Customer directory, contact details, order/return history, and service appointment summaries (total, completed, cancelled/missed, spend).
- **Products (`/dashboard/products`):** SKU catalog supporting retail goods, menu items, ingredients, prepared components, and raw materials.
- **Inventory (`/dashboard/inventory`):** Real-time stock quantities, low-stock thresholds, expiry/wastage tracking (restaurant), and immutable `inventory_movements` audit logs.
- **Orders (`/dashboard/orders`):** Order creation, status transitions, payment status sync, shipment tracking display (E-commerce), and service channel / kitchen prep tracking (Restaurant).
- **Payments (`/dashboard/payments`):** Gateway configuration (Razorpay or Sandbox), transaction ledger, webhook synchronization, and partial/full refund modal.
- **Team (`/dashboard/team`):** Workspace member roster, email invitations, role updates, and removals.
- **Workspaces & Settings (`/dashboard/settings`, `/dashboard/workspaces/new`, `/dashboard/modules`):** Workspace metadata, module visibility, workspace switching, and deletion.
- **Analytics (`/dashboard/ecommerce-analytics`, `/dashboard/restaurant-analytics`, `/dashboard/campaign-analytics`):** Real-data operational and revenue dashboards tailored to each vertical.

---

## 8. Multi-Workspace Architecture & Role-Based Access Control

Orbis supports a many-to-many relationship between `auth.users` and `businesses` via `business_members`:

- **Roles:** `owner`, `admin`, and `member`.
- **Active Workspace Resolution (`lib/business-workspace.ts`):**
  1. Authenticates the user via `supabase.auth.getUser()`.
  2. Reads `orbis-active-business` HTTP-only/server cookie.
  3. Verifies that the cookie's `business_id` matches an actual `business_members` row for the current user (preventing cookie tampering / cross-tenant access).
  4. Falls back to the user's memberships if no cookie is set, and loads `enabledModuleKeys` from `business_modules`.
  5. When `requiredModule` is passed to `getActiveBusinessContext(requiredModule)`, checks `isModuleAvailable` against `lib/modules/registry.ts` and returns `module-disabled` if inactive.
- **Permission Boundaries:**
  - `owner`: Full workspace control, action approvals, billing/payment gateway configuration, member role management, and workspace deletion.
  - `admin`: Operational management, member invitations (within permission rules), insight generation, and business profile edits.
  - `member`: Read access to workspace data, plus scoped updates (e.g., updating their own assigned consulting tasks or kitchen statuses).

### Workspaces & Team Collaboration

![Orbis Multi-Workspace Switcher](docs/screenshots/workspaces.png)

![Orbis Team Management](docs/screenshots/team-management.png)

![Orbis Team Invitation](docs/screenshots/team-invitation.png)

---

## 9. Technology Stack

Verified from `package.json` and project configuration:

| Layer | Technology / Package | Version |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router, Turbopack, Server Actions) | `^16.5.1` |
| **UI Library** | React & React DOM | `^19.3.1` |
| **Language** | TypeScript | `^7.0.2` |
| **Database & Auth** | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | `^2.100.1` / `^0.10.0` |
| **Validation** | Zod | `^4.6.7` |
| **AI Providers** | Google Gemini (`gemini-3.5-flash-lite`), Groq (`openai/gpt-oss-120b`) | REST API |
| **Payments** | Razorpay Orders, Checkout, Refunds & Webhooks | REST API + HMAC-SHA256 |
| **CLI & Tooling** | Supabase CLI (`supabase`), `@types/node`, `@types/react` | `^3.5.0`, `^26.6.11`, `^19.3.3` |
| **Hosting** | Vercel (`vercel.json` with `"framework": "nextjs"`) | — |

---

## 10. System Architecture & Key Workflows

### High-Level System Architecture

```mermaid
flowchart TB
  User["Authenticated User / Customer / Client"] --> NextApp["Next.js 16 App Router (SSR + Server Actions)"]
  NextApp --> Proxy["proxy.ts (Session Refresh & Route Protection)"]
  NextApp --> WorkspaceCtx["getActiveBusinessContext() + Module Registry"]
  WorkspaceCtx --> SupabaseSSR["Supabase SSR Client (User JWT + RLS)"]
  SupabaseSSR --> Postgres[("Supabase PostgreSQL (53 Tables, 110+ RLS Policies, RPCs)")]
  NextApp --> AIProvider["AI Provider Layer (lib/assistant/provider.ts)"]
  AIProvider -->|"Primary"| Gemini["Google Gemini (gemini-3.5-flash-lite)"]
  AIProvider -->|"Fallback"| Groq["Groq (openai/gpt-oss-120b)"]
  NextApp --> RazorpayAPI["Razorpay REST API (Orders & Refunds)"]
  RazorpayWebhook["Razorpay Webhooks"] --> WebhookRoute["/api/payments/razorpay/webhook"]
  Cron["Scheduled Cron"] --> CronRoute["/api/cron/business-insights"]
  WebhookRoute --> AdminClient["Supabase Admin Client (Service Role)"]
  CronRoute --> AdminClient
  AdminClient --> Postgres
```

### E-commerce Checkout & Payment Synchronization Workflow

```mermaid
sequenceDiagram
  actor Customer
  participant Store as "/store/[slug]"
  participant RPC as "Supabase RPC (place_storefront_order)"
  participant RZP as "Razorpay API"
  participant Webhook as "/api/payments/razorpay/webhook"
  participant DB as "PostgreSQL (orders & payment_transactions)"

  Customer->>Store: Submit cart & shipping details
  Store->>RPC: Validate stock, shipping & create order + transaction
  RPC-->>Store: Order & Transaction IDs
  Store->>RZP: Create Razorpay Order (receipt + notes)
  RZP-->>Store: razorpay_order_id
  Customer->>RZP: Complete Checkout (UPI / Card / Netbanking)
  RZP-->>Store: Payment signature returned to client
  RZP->>Webhook: POST payment.captured / order.paid (x-razorpay-signature)
  Webhook->>Webhook: Verify HMAC-SHA256 signature
  Webhook->>DB: record_payment_transaction_status RPC
  DB-->>Webhook: Order marked paid & transaction succeeded
```

---

## 11. Database Architecture

Orbis runs on **Supabase PostgreSQL** with **43 sequential migrations** (`supabase/migrations/20261208202000` through `20261210220000`), defining **53 `public` tables**, **42 `public` triggers** (plus `auth.users.on_auth_user_created`), **110 `public` RLS policies**, and **3 `storage.objects` policies**.

### Major Domain Tables

- **Multi-Tenancy & Access:** `businesses`, `business_members`, `business_modules`, `team_invitations`, `profiles`
- **Core Commerce & Inventory:** `customers`, `products`, `orders`, `order_items`, `inventory_movements`
- **Services & Consulting:** `services`, `appointments`, `engagements`, `engagement_tasks`, `engagement_invoices`, `invoice_payments`
- **Marketing & Creative Agency:** `campaigns`, `campaign_tasks`, `creative_deliverables`, `deliverable_revisions`, `deliverable_reviews`, `content_calendar_posts`, `campaign_channel_metrics`
- **Manufacturing & Restaurant Operations:** `bill_of_materials`, `bom_items`, `production_orders`, `production_consumptions`, `quality_inspections`, `suppliers`, `purchase_orders`, `purchase_order_items`, `production_cost_entries`, `workers`, `machines`, `work_assignments`, `dining_tables`, `table_reservations`, `kitchen_tickets`, `restaurant_service_configs`, `kitchen_wastage_logs`
- **E-commerce & Payments:** `storefront_configs`, `shipping_methods`, `shipments`, `order_returns`, `payment_gateway_configs`, `payment_transactions`
- **AI & Insights:** `business_insight_reports`, `business_insights`, `business_insight_actions`

### Key Database Safeguards & Functions

- **Atomic Transactional RPCs:** `create_business_workspace`, `place_storefront_order`, `create_order_return`, `record_payment_transaction_status`, `generate_business_insight_report`, and recipe-based stock deduction RPCs.
- **Database-Level Integrity:** Double-booking prevention on `appointments` and `table_reservations`, `orders` total amount constraints, `payment_gateway_provider` enum (`sandbox`, `razorpay`), and cascade/cleanup logic on workspace deletion.
- **Row Level Security:** Every business-scoped table checks membership in `business_members` for `auth.uid()`, preventing cross-workspace reads or writes even if an ID is guessed.

---

## 12. Authentication & Authorization Flow

```mermaid
flowchart TD
  Req["Incoming Request"] --> Proxy["proxy.ts (Supabase SSR Middleware)"]
  Proxy -->|"Protected route & no user"| Login["Redirect to /login"]
  Proxy -->|"Auth route & authenticated"| Dash["Redirect to /dashboard"]
  Login -->|"Email/Password or OAuth"| Callback["/auth/callback"]
  Callback -->|"Authenticated"| CheckMem{"Has business_members?"}
  CheckMem -->|"No"| Onboard["/onboarding (Create Business or Accept Invite)"]
  CheckMem -->|"Yes"| ResolveCookie{"Valid orbis-active-business cookie?"}
  ResolveCookie -->|"Yes"| ActiveDash["Load Active Workspace Dashboard"]
  ResolveCookie -->|"Multiple & none selected"| SelectWS["Select or Default Workspace"]
  Onboard -->|"Create Business RPC"| ActiveDash
  Onboard -->|"Accept Invitation (/invite)"| ActiveDash
```

- **`proxy.ts`:** Refreshes Supabase SSR cookies on every request and protects `/dashboard/:path*` and `/onboarding/:path*`.
- **Workspace & Module Guard:** Dashboard pages and Server Actions call `getActiveBusinessContext(moduleKey?)` to enforce membership, role authorization (`owner` / `admin` / `member`), and module availability.

---

## 13. API Routes, Server Actions & Integrations

### HTTP API Routes (`app/api/` & `app/auth/`)

| Endpoint | Method | Purpose | Auth / Verification |
| :--- | :--- | :--- | :--- |
| `/api/cron/business-insights` | `POST` | Generates daily `generate_business_insight_report` + AI prioritization for all businesses with `insights` enabled. | `Authorization: Bearer <CRON_SECRET>` using `crypto.timingSafeEqual`. |
| `/api/payments/razorpay/webhook` | `POST` | Synchronizes Razorpay payment captures, failures, and refunds with `payment_transactions` and `orders`. | `x-razorpay-signature` HMAC-SHA256 verification using `RAZORPAY_WEBHOOK_SECRET`. |
| `/auth/callback` | `GET` | Exchanges Supabase auth code for a session cookie and redirects to onboarding or dashboard. | Supabase PKCE / OAuth callback verification. |

### Server Actions & Public Routes

- **Server Actions:** All dashboard mutations (`app/dashboard/*/actions.ts`) run as Next.js Server Actions with `"use server"`, Zod input validation (`lib/validations/*.ts`), `getActiveBusinessContext` authorization, and `revalidatePath`.
- **Public Customer/Client Routes:**
  - `/store/[slug]`: Public E-commerce storefront and checkout.
  - `/review/[token]`: Token-scoped external client review and approval portal for agency deliverables.
  - `/invite`: Team invitation acceptance flow.

---

## 14. Razorpay Payment Integration & Webhook Handling

Implemented in `lib/payments/razorpay.ts` and `app/api/payments/razorpay/webhook/route.ts`:

- **Supported Providers (`payment_gateway_provider` enum):** `razorpay` and `sandbox` (built-in test gateway). Stripe has been completely removed from both application code and database enums.
- **Order Creation:** `createRazorpayOrder` calls `https://api.razorpay.com/v1/orders` with Basic Auth (`RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`), converting amounts to subunits (`Math.round(amount * 100)`) and attaching `business_id`, `order_id`, and `transaction_id` in `notes`.
- **Signature Verification:** Checkout signatures and webhook payloads are verified with HMAC-SHA256 and `timingSafeEqual`.
- **Handled Webhook Events:**
  - `payment.captured`, `order.paid` → marks transaction `succeeded` via `record_payment_transaction_status` RPC.
  - `payment.failed` → marks transaction `failed` with Razorpay's `error_description` / `error_reason`.
  - `refund.created`, `refund.processed` → calculates cumulative refunded delta and updates status to `partially_refunded` or `refunded`.
- **Test Mode Support:** Supports Razorpay Test Mode (`rzp_test_...`) including UPI test flows (`success@razorpay`, `failure@razorpay`) and test cards, as well as the built-in Sandbox gateway when Razorpay keys are not used.

---

## 15. Supabase Integration

- **Clients (`lib/supabase/`):**
  - `client.ts`: Browser client via `@supabase/ssr` (`createBrowserClient`).
  - `server.ts`: Server Component / Server Action client reading Next.js `cookies()`.
  - `admin.ts`: Service-role client (`SUPABASE_SERVICE_ROLE_KEY`, `server-only`) used strictly for trusted backend operations such as webhook processing and cron insight generation.
  - `env.ts`: Validates required Supabase URL and anon key environment variables.
- **Features Used:** Supabase Auth (email/password, session cookies), PostgreSQL (53 tables, enums, triggers, RPCs), Row Level Security (110+ policies), and Supabase Storage (creative deliverables & asset uploads).

---

## 16. Project Folder Structure

```text
orbis/
├── app/
│   ├── (auth)/                   # Login and signup routes
│   ├── api/
│   │   ├── cron/business-insights/ # Daily automated insight report endpoint
│   │   └── payments/razorpay/webhook/ # Razorpay HMAC-verified webhook handler
│   ├── auth/callback/            # Supabase OAuth / email auth callback
│   ├── dashboard/                # Protected multi-industry workspace routes
│   │   ├── [section]/            # Dynamic fallback / section handling
│   │   ├── appointments/         # Services: appointment booking & scheduling
│   │   ├── bom/                  # Manufacturing & Restaurant: Bills of Materials / Recipes
│   │   ├── campaign-analytics/   # Agency: channel metrics & ROAS
│   │   ├── campaign-tasks/       # Agency: campaign task tracking
│   │   ├── campaigns/            # Agency: client marketing campaigns
│   │   ├── command-center/       # AI Command Center chat & context actions
│   │   ├── content-calendar/     # Agency: scheduled content planner
│   │   ├── customers/            # Shared CRM & customer history
│   │   ├── deliverables/         # Agency: creative assets & revision history
│   │   ├── ecommerce-analytics/  # E-commerce: store KPIs & LTV
│   │   ├── engagements/          # Consulting: client engagements
│   │   ├── fulfillment/          # E-commerce: packing, carriers & shipments
│   │   ├── insights/             # AI Insights & owner action approvals
│   │   ├── inventory/            # Stock, Kitchen Stock, movements & alerts
│   │   ├── invoices/             # Consulting: multi-invoice & payment tracking
│   │   ├── kitchen/              # Legacy route redirecting to unified Orders
│   │   ├── modules/              # Workspace module configuration
│   │   ├── orders/               # Unified orders (Retail, Restaurant, E-commerce)
│   │   ├── payments/             # Gateway config, transactions & refunds
│   │   ├── procurement/          # Suppliers & purchase orders
│   │   ├── production/           # Manufacturing: production orders
│   │   ├── production-costing/   # Manufacturing: material, labor & overhead costs
│   │   ├── products/             # Catalog (Products / Menu Items / Ingredients)
│   │   ├── quality-control/      # Manufacturing: QC inspections & defect rates
│   │   ├── restaurant-analytics/ # Restaurant: sales, food cost & wastage
│   │   ├── restaurant-services/  # Restaurant: dine-in, takeaway & delivery config
│   │   ├── returns/              # E-commerce: return requests & restocking
│   │   ├── services/             # Services: service catalog
│   │   ├── settings/             # General settings, workspace info & Danger Zone
│   │   ├── storefront/           # E-commerce: public store & shipping settings
│   │   ├── tables/               # Restaurant: floor layout & reservations
│   │   ├── tasks/                # Consulting: engagement tasks
│   │   ├── team/                 # Team roster, invitations & roles
│   │   ├── workforce-machines/   # Manufacturing: operators & machine availability
│   │   └── workspaces/new/       # Create additional workspaces
│   ├── invite/                   # Team invitation acceptance route
│   ├── onboarding/               # Owner business creation & invite onboarding
│   ├── review/                   # External client deliverable review portal
│   ├── store/                    # Public E-commerce storefront (/store/[slug])
│   ├── layout.tsx & page.tsx     # Root layout and public landing page
├── components/                   # Modular UI components grouped by domain
├── lib/
│   ├── assistant/provider.ts     # Gemini primary + Groq fallback LLM client
│   ├── insights/report.ts        # Insight Zod schemas & AI prioritization
│   ├── modules/registry.ts       # Module definitions & availability rules
│   ├── payments/razorpay.ts      # Razorpay REST & HMAC verification helpers
│   ├── supabase/                 # Browser, server, admin & env helpers
│   ├── validations/              # 16 domain-specific Zod validation modules
│   ├── business-workspace.ts     # Active workspace & cookie resolution
│   ├── inventory-alerts.ts       # Shared low-stock / out-of-stock calculations
│   ├── onboarding-tour.ts        # Industry-adaptive interactive tour definitions
│   └── team-invitations.ts       # Invitation helpers
├── supabase/
│   └── migrations/               # 43 sequential PostgreSQL migrations
├── types/                        # Generated Supabase & domain TypeScript types
├── proxy.ts                      # Next.js request proxy for Supabase Auth
├── package.json                  # Dependencies and scripts
└── vercel.json                   # Vercel Next.js framework configuration
```

---

## 17. Installation & Local Development

### Prerequisites

- Node.js 20+ and `npm`
- A Supabase project (cloud or local Supabase CLI)
- Optional: Google Gemini / Groq API keys for AI Command Center, and Razorpay Test Mode keys for live gateway checkout

### Steps

```bash
# 1. Clone the repository
git clone <your-repository-url>
cd orbis

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
# Populate .env.local with your Supabase, AI, Cron, and Razorpay values

# 4. Run TypeScript check
npm run typecheck

# 5. Start the development server
npm run dev
```

Open `http://localhost:3000` to view the landing page, sign up, and enter onboarding.

### Production Verification Commands

```bash
npm run typecheck   # Runs tsc --noEmit
npm run build       # Runs next build
npm run start       # Starts the production server
```

---

## 18. Environment Variables

Defined in `.env.example`. **Never commit `.env` or `.env.local` to version control.**

| Variable | Required | Scope | Description & Example Placeholder |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public / Server | Your Supabase project URL (`https://your-project-ref.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public / Server | Your Supabase project anonymous/publishable key (`your-supabase-anon-key`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (Webhooks/Cron) | Server-only | Supabase service role key for admin RPCs in webhooks and cron (`your-supabase-service-role-key`). |
| `CRON_SECRET` | Yes (Cron) | Server-only | Random secret protecting `POST /api/cron/business-insights` (`your-random-cron-secret`). |
| `GEMINI_API_KEY` | Recommended | Server-only | Google AI Studio API key for primary `gemini-3.5-flash-lite` assistant (`your-gemini-api-key`). |
| `GROQ_API_KEY` | Optional | Server-only | Groq API key for automatic `openai/gpt-oss-120b` fallback (`your-groq-api-key`). |
| `RAZORPAY_KEY_ID` | Optional (E-commerce) | Server / Checkout | Razorpay Key ID—use `rzp_test_...` for Test Mode (`rzp_test_your_key_id`). |
| `RAZORPAY_KEY_SECRET` | Optional (E-commerce) | Server-only | Razorpay Key Secret matching the Key ID (`your-razorpay-key-secret`). |
| `RAZORPAY_WEBHOOK_SECRET` | Optional (E-commerce) | Server-only | Webhook signing secret configured in Razorpay Dashboard (`your-razorpay-webhook-secret`). |

---

## 19. Database Setup & Migrations

All schema definitions, RLS policies, triggers, and RPCs live in `supabase/migrations/` (43 migration files from `20261208202000_initial_business_schema.sql` to `20261210220000_services_remove_retail_modules.sql`).

```bash
# Link to your remote Supabase project
npx supabase link --project-ref <your-project-ref>

# Push all pending migrations to the linked database
npx supabase db push

# Verify local and remote migration history match
npx supabase migration list --remote
```

> **Note:** If deploying against an existing Supabase database that was provisioned manually, baseline already-applied migrations with `npx supabase migration repair --status applied <version>` before running `db push` rather than resetting data.

---

## 20. Deployment on Vercel

1. **Connect Repository:** Import the repository into Vercel with the project root set to the repository root (`vercel.json` specifies `{ "framework": "nextjs" }`).
2. **Configure Environment Variables:** Add all required variables from Section 18 in **Vercel Project Settings → Environment Variables**.
3. **Configure Razorpay Webhook:**
   - Endpoint URL: `https://<your-domain>/api/payments/razorpay/webhook`
   - Secret: Match `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`
4. **Configure Daily Insights Cron (Optional):** Schedule an authenticated `POST` request to `https://<your-domain>/api/cron/business-insights` with header `Authorization: Bearer <CRON_SECRET>`.
5. **Deploy:** Push to your production branch; Vercel runs `npm run build` (`next build`).

---

## 21. Security Considerations & Error Handling

- **Row Level Security (RLS):** Enabled across business-scoped tables so database queries executed with the user's Supabase JWT cannot access other workspaces.
- **Server-Only Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET` are never exposed to client bundles (`import "server-only"` enforced in sensitive `lib/` modules).
- **Constant-Time Secret Comparison:** `crypto.timingSafeEqual` is used for both `CRON_SECRET` Bearer verification and Razorpay webhook signature verification.
- **Schema Validation:** All Server Actions and AI provider responses are validated with Zod before execution or persistence.
- **AI Guardrails:** Context payloads are filtered by enabled workspace modules (`filterAssistantContext`), and system prompts explicitly treat context and user inputs as untrusted data.
- **Sanitized Errors:** Server Actions and AI failure handlers log minimal diagnostic codes server-side and return user-friendly messages without leaking stack traces or credentials.

---

## 22. Screenshots

All application screenshots are stored in `docs/screenshots/` and embedded in their respective sections above:

| Area | Screenshot File |
| :--- | :--- |
| **Landing Page (`/`)** | [landing-page.png](docs/screenshots/landing-page.png) |
| **Onboarding (`/onboarding`)** | [onboarding.png](docs/screenshots/onboarding.png) |
| **Interactive Workspace Tour** | [workspace-tour.png](docs/screenshots/workspace-tour.png) |
| **Multi-Workspace Switcher** | [workspaces.png](docs/screenshots/workspaces.png) |
| **Team Management (`/dashboard/team`)** | [team-management.png](docs/screenshots/team-management.png) |
| **Team Invitation (`/invite`)** | [team-invitation.png](docs/screenshots/team-invitation.png) |
| **Retail Dashboard** | [retail-dashboard.png](docs/screenshots/retail-dashboard.png) |
| **Restaurant Dashboard** | [restaurant-dashboard.png](docs/screenshots/restaurant-dashboard.png) |
| **Services Dashboard** | [services-dashboard.png](docs/screenshots/services-dashboard.png) |
| **Consulting Dashboard** | [consulting-dashboard.png](docs/screenshots/consulting-dashboard.png) |
| **Marketing Agency Dashboard** | [marketing-agency-dashboard.png](docs/screenshots/marketing-agency-dashboard.png) |
| **Manufacturing Dashboard** | [manufacturing-dashboard.png](docs/screenshots/manufacturing-dashboard.png) |
| **E-commerce Dashboard** | [ecommerce-dashboard.png](docs/screenshots/ecommerce-dashboard.png) |
| **AI Command Center** | [ai-command-center.png](docs/screenshots/ai-command-center.png) |
| **Insights & Actions** | [insights.png](docs/screenshots/insights.png) |

---

## 23. Future Improvements & Known Limitations

Based on the current codebase:

- **Automated Test Suite:** `package.json` currently defines `typecheck` (`tsc --noEmit`) and `build` (`next build`), but does not yet include an automated unit, integration, or Playwright E-commerce/UI test suite.
- **Insights Module Availability Check:** In `lib/modules/registry.ts`, `isModuleAvailable` currently gates the `insights` sidebar entry on Retail, Services, Consulting, or Agency module combinations, whereas `generatedReportSchema` (`lib/insights/report.ts`) and the SQL RPC already define Manufacturing, Restaurant, and E-commerce insight kinds. Aligning `isModuleAvailable` for those three industries will surface their Insights UI directly when enabled.
- **Campaign Analytics Data Source:** `campaign-analytics` supports manual channel metric entry (`impressions`, `reach`, `clicks`, `conversions`, `spend`, `ROAS`); automated OAuth syncing from external ad platforms (Meta Ads, Google Ads) is a future enhancement.
- **Multi-Currency Support:** Default currency across storefronts, orders, and reporting RPCs is currently standardized to `INR` (`₹`). Per-workspace configurable currency selection is a future enhancement.
- **Email Delivery Configuration:** Team invitations rely on Supabase Auth / invitation records; production deployments should configure a custom SMTP provider in Supabase Auth for reliable external email delivery.

---

## 24. Conclusion

Orbis demonstrates how a single multi-tenant Next.js and Supabase architecture can adapt cleanly across eight distinct business verticals without sacrificing data isolation, code reuse, or operational depth. By combining industry-aware module provisioning, transactional PostgreSQL RPCs, Razorpay payment synchronization, and a grounded dual-provider AI layer, Orbis provides a scalable foundation for modern multi-industry business management.
# Orbis

**AI-Powered, Multi-Industry Business Operations & Management Platform**

Orbis is a full-stack, multi-tenant SaaS platform built with Next.js 16, React 19, TypeScript, and Supabase. Instead of forcing every business into a generic retail dashboard, Orbis adapts its workspace modules, database workflows, analytics, and AI intelligence to the specific industry selected during onboarding—supporting **Retail**, **Restaurant / Food Service**, **Services**, **Consulting**, **Marketing & Creative Agencies**, **Manufacturing**, **E-commerce**, and **Other**.

---

## Table of Contents

- [1. Overview](#1-overview)
- [2. Problem Statement & Motivation](#2-problem-statement--motivation)
- [3. Vision & Key Objectives](#3-vision--key-objectives)
- [4. Major Features & Capabilities](#4-major-features--capabilities)
- [5. Industry-Specific Functionality](#5-industry-specific-functionality)
- [6. AI Command Center & Insights Engine](#6-ai-command-center--insights-engine)
- [7. Core Modules](#7-core-modules)
- [8. Multi-Workspace Architecture & Role-Based Access Control](#8-multi-workspace-architecture--role-based-access-control)
- [9. Technology Stack](#9-technology-stack)
- [10. System Architecture & Key Workflows](#10-system-architecture--key-workflows)
- [11. Database Architecture](#11-database-architecture)
- [12. Authentication & Authorization Flow](#12-authentication--authorization-flow)
- [13. API Routes, Server Actions & Integrations](#13-api-routes-server-actions--integrations)
- [14. Razorpay Payment Integration & Webhook Handling](#14-razorpay-payment-integration--webhook-handling)
- [15. Supabase Integration](#15-supabase-integration)
- [16. Project Folder Structure](#16-project-folder-structure)
- [17. Installation & Local Development](#17-installation--local-development)
- [18. Environment Variables](#18-environment-variables)
- [19. Database Setup & Migrations](#19-database-setup--migrations)
- [20. Deployment on Vercel](#20-deployment-on-vercel)
- [21. Security Considerations & Error Handling](#21-security-considerations--error-handling)
- [22. Screenshots](#22-screenshots)
- [23. Future Improvements & Known Limitations](#23-future-improvements--known-limitations)
- [24. Conclusion](#24-conclusion)

---

## 1. Overview

Orbis unifies daily business operations, team collaboration, financial tracking, and AI-assisted decision-making under a single multi-workspace architecture. A single authenticated user can own one business, join several others as an admin or member, and switch between workspaces seamlessly via a persistent active-workspace cookie (`orbis-active-business`).

Key architectural highlights:

- **Industry-Adaptive Workspaces:** Selecting an industry configures the workspace's enabled modules in `business_modules`, tailoring navigation, forms, KPIs, and AI context without duplicating core infrastructure.
- **Strict Tenant Isolation:** Every table enforces business-level isolation via Supabase Row Level Security (RLS), membership checks, and server-side workspace resolution (`getActiveBusinessContext`).
- **Dual-Provider AI Layer:** Combines deterministic PostgreSQL-computed insight reports (`generate_business_insight_report`) with LLM-powered prioritization and natural-language Q&A via Google Gemini (`gemini-3.5-flash-lite`) and Groq (`openai/gpt-oss-120b`) fallback.
- **End-to-End E-commerce & Payments:** Includes public storefronts (`/store/[slug]`), cart & checkout RPCs, Razorpay checkout + HMAC-SHA256 webhook verification, and a built-in Sandbox gateway for testing.

---

## 2. Problem Statement & Motivation

Small and mid-sized businesses rarely fit into a single operational template. A restaurant needs table layouts, kitchen order queues, and recipe-based ingredient deduction; a consulting firm needs client engagements, task ownership, and multi-invoice tracking; a manufacturer needs Bills of Materials (BOM), production runs, quality control, and procurement; and an agency needs campaigns, creative deliverables, and client approval links.

Using separate tools for each function creates fragmented data, inconsistent permissions, and high subscription overhead. Conversely, generic "all-in-one" CRMs overwhelm non-technical teams with irrelevant modules (such as showing retail inventory to a service provider).

Orbis solves this by providing a **shared multi-tenant core** (authentication, workspaces, RBAC, customers, orders, inventory movements, payments, AI) paired with **industry-specific operational modules** that activate automatically based on the business type.

---

## 3. Vision & Key Objectives

- **Adaptive by Default:** Automatically provision the right operational modules, terminology, and dashboards for each industry without manual configuration.
- **Single Source of Truth:** Connect customers, orders, inventory, payments, tasks, and analytics in one relational PostgreSQL schema so downstream actions (such as order fulfillment or recipe deduction) update stock and revenue consistently.
- **Actionable AI Grounded in Real Data:** Eliminate hallucinated metrics by computing structured evidence inside PostgreSQL RPCs and constraining LLM prompts to verified workspace facts.
- **Enterprise-Grade Multi-Tenancy:** Support users belonging to multiple businesses with distinct roles (`owner`, `admin`, `member`) enforced at both the Next.js server layer and PostgreSQL RLS layer.

---

## 4. Major Features & Capabilities

- **Public Marketing Landing Page (`/`):** Dark SaaS landing experience highlighting supported industries, interactive previews, and authentication entry points.
- **Flexible Onboarding (`/onboarding`) & Invitations (`/invite`):** New users can create a business, accept a pending workspace invitation, or do both under one account. Newly created workspaces launch an industry-adapted interactive onboarding tour (`lib/onboarding-tour.ts`).
- **Multi-Workspace Switching (`/dashboard/workspaces/new`):** Switch between owned and joined workspaces from the sidebar; displays the user's role per workspace.
- **Business Settings & Danger Zone (`/dashboard/settings`):** View/edit business profile (owners/admins), inspect enabled modules and member counts, and perform owner-only workspace deletion with exact-name confirmation.
- **Team & Member Management (`/dashboard/team`):** Invite members by email, manage pending invitations, promote/demote roles (`admin` / `member`), and remove members while protecting the owner from accidental self-removal.
- **INR-First Currency Support:** Default currency configured to `INR` (`₹`) across storefront, orders, invoices, and reporting RPCs.

---

## 5. Industry-Specific Functionality

Orbis tailors enabled modules, routes, and UI workflows per industry:

| Industry | Enabled Operational Modules & Routes | Key Workflows |
| :--- | :--- | :--- |
| **Retail** | `overview`, `customers`, `products`, `inventory`, `orders`, `insights`, `command-center` | Product catalog, SKU stock tracking, low-stock alerts, POS/manual orders, sales trends, and stock movement history. |
| **Restaurant / Food Service** | `overview`, `customers`, `products` (Menu Items / Ingredients / Prepared Components), `inventory` (Kitchen Stock), `bom` (Recipes), `procurement`, `orders` (Unified Customer & Kitchen Orders), `tables`, `restaurant-services`, `restaurant-analytics`, `insights`, `command-center` | Dine-in, takeaway, and delivery service channels; floor table layout, walk-ins, and reservation conflict prevention; unified order-to-kitchen status flow; BOM recipe-based ingredient stock deduction on order completion. |
| **Services** | `overview`, `customers`, `services`, `appointments`, `insights`, `command-center` | Service catalog (pricing & duration), employee-assigned appointment booking, database-level double-booking prevention, customer appointment history. Retail modules (`products`, `inventory`, `orders`) are excluded. |
| **Consulting** | `overview`, `customers`, `engagements`, `tasks`, `invoices`, `insights`, `command-center` | Client management, engagement objectives & deadlines, project task breakdown with member status updates/notes, multiple invoices per engagement with partial/full payment tracking. |
| **Marketing & Creative Agencies** | `overview`, `customers`, `campaigns`, `campaign-tasks`, `deliverables`, `content-calendar`, `campaign-analytics`, `insights`, `command-center` | B2B client accounts, multi-channel campaigns & budgets, creative deliverables with file uploads/links, revision history, token-based external client review & approval (`/review`), content scheduling calendar, and channel ROAS/spend analytics. |
| **Manufacturing** | `overview`, `products`, `inventory`, `bom`, `production`, `quality-control`, `procurement`, `production-costing`, `workforce-machines`, `insights`, `command-center` | Multi-level raw material BOMs, production orders consuming raw materials and adding finished goods, QC inspections (accepted vs. rejected/rework quantities), supplier POs, material/labor/overhead costing, operator & machine scheduling. |
| **E-commerce** | `overview`, `customers`, `products`, `inventory`, `orders`, `storefront`, `fulfillment`, `returns`, `payments`, `ecommerce-analytics`, `insights`, `command-center` | Public storefront (`/store/[slug]`), cart & stock-validated checkout, Razorpay & Sandbox payments, carrier/shipment tracking, return requests with restocking & refunds, and store LTV/conversion analytics. |
| **Other** | Core workspace (`overview`, `customers`, `products`, `inventory`, `orders`, `insights`, `command-center`, plus configurable modules) | General business operations with flexible module management (`/dashboard/modules`). |

---

## 6. AI Command Center & Insights Engine

Orbis separates **fact computation** from **language generation** so AI outputs remain grounded in live workspace data.

### 6.1 AI Command Center (`/dashboard/command-center`)

- **Context Filtering (`app/dashboard/command-center/actions.ts`):** `askBusinessAssistant` resolves the active workspace via `getActiveBusinessContext("command-center")`, validates input with Zod (`question` 2–1,200 chars, up to 10 `history` turns), and calls `filterAssistantContext` to strip any metrics belonging to disabled modules before sending context to an LLM.
- **Industry-Aware Context:** Dynamically includes service/appointment, consulting, agency, manufacturing, restaurant, or e-commerce summaries depending on enabled modules.
- **Prompt Injection Defense (`lib/assistant/provider.ts`):** System instructions explicitly treat both business JSON context and user messages as untrusted data, prohibit inventing figures, and enforce distinguishing *ordered revenue* from *collected revenue*.

### 6.2 Dual-Provider LLM Integration & Fallback Mechanism

Implemented in `lib/assistant/provider.ts`:

1. **Primary Provider — Google Gemini:**
   - Model: `gemini-3.5-flash-lite`
   - Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent`
   - Auth header: `x-goog-api-key` (`GEMINI_API_KEY`)
   - Config: `temperature: 0.2`, `maxOutputTokens: 700`, `AbortSignal.timeout(18_000)`
2. **Fallback Provider — Groq:**
   - Model: `openai/gpt-oss-120b`
   - Endpoint: `https://api.groq.com/openai/v1/chat/completions`
   - Auth header: `Authorization: Bearer <GROQ_API_KEY>`
   - Config: `temperature: 0.2`, `max_tokens: 700`, `AbortSignal.timeout(18_000)`
3. **Failure Handling:** If Gemini is unconfigured or fails (HTTP 401/403/402/429/404/5xx, timeout, network error, or invalid schema), `getAssistantAnswer` automatically falls back to Groq. If both fail, sanitized failure reasons are returned without leaking API keys or internal stack traces.

### 6.3 Insights & Actions (`/dashboard/insights`)

- **Evidence Generation:** The PostgreSQL RPC `generate_business_insight_report(p_business_id)` computes structured insights and recommended actions directly from live database tables, validated in TypeScript via `generatedReportSchema` (`lib/insights/report.ts`).
- **AI Prioritization:** `prioritizeInsightReport` passes computed insight summaries to `getAssistantAnswer`, asking for a JSON `priorityOrder` array; if AI is unavailable or returns invalid JSON, Orbis falls back cleanly to `"rules"`-based priority ordering.
- **Action Approval Workflow:** Owners and admins can trigger report generation (`generateBusinessInsights`), while only `owner` members can approve or reject suggested actions.
- **Automated Daily Generation:** `POST /api/cron/business-insights` iterates enabled `insights` modules and generates once-daily reports per business.

---

## 7. Core Modules

- **Overview (`/dashboard`):** Live KPI cards, deterministic 6-month `SalesOverviewChart`, low-stock/out-of-stock alerts (`lib/inventory-alerts.ts`), and recent activity.
- **Customers (`/dashboard/customers`):** Customer directory, contact details, order/return history, and service appointment summaries (total, completed, cancelled/missed, spend).
- **Products (`/dashboard/products`):** SKU catalog supporting retail goods, menu items, ingredients, prepared components, and raw materials.
- **Inventory (`/dashboard/inventory`):** Real-time stock quantities, low-stock thresholds, expiry/wastage tracking (restaurant), and immutable `inventory_movements` audit logs.
- **Orders (`/dashboard/orders`):** Order creation, status transitions, payment status sync, shipment tracking display (E-commerce), and service channel / kitchen prep tracking (Restaurant).
- **Payments (`/dashboard/payments`):** Gateway configuration (Razorpay or Sandbox), transaction ledger, webhook synchronization, and partial/full refund modal.
- **Team (`/dashboard/team`):** Workspace member roster, email invitations, role updates, and removals.
- **Workspaces & Settings (`/dashboard/settings`, `/dashboard/workspaces/new`, `/dashboard/modules`):** Workspace metadata, module visibility, workspace switching, and deletion.
- **Analytics (`/dashboard/ecommerce-analytics`, `/dashboard/restaurant-analytics`, `/dashboard/campaign-analytics`):** Real-data operational and revenue dashboards tailored to each vertical.

---

## 8. Multi-Workspace Architecture & Role-Based Access Control

Orbis supports a many-to-many relationship between `auth.users` and `businesses` via `business_members`:

- **Roles:** `owner`, `admin`, and `member`.
- **Active Workspace Resolution (`lib/business-workspace.ts`):**
  1. Authenticates the user via `supabase.auth.getUser()`.
  2. Reads `orbis-active-business` HTTP-only/server cookie.
  3. Verifies that the cookie's `business_id` matches an actual `business_members` row for the current user (preventing cookie tampering / cross-tenant access).
  4. Falls back to the user's memberships if no cookie is set, and loads `enabledModuleKeys` from `business_modules`.
  5. When `requiredModule` is passed to `getActiveBusinessContext(requiredModule)`, checks `isModuleAvailable` against `lib/modules/registry.ts` and returns `module-disabled` if inactive.
- **Permission Boundaries:**
  - `owner`: Full workspace control, action approvals, billing/payment gateway configuration, member role management, and workspace deletion.
  - `admin`: Operational management, member invitations (within permission rules), insight generation, and business profile edits.
  - `member`: Read access to workspace data, plus scoped updates (e.g., updating their own assigned consulting tasks or kitchen statuses).

---

## 9. Technology Stack

Verified from `package.json` and project configuration:

| Layer | Technology / Package | Version |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router, Turbopack, Server Actions) | `^16.5.1` |
| **UI Library** | React & React DOM | `^19.3.1` |
| **Language** | TypeScript | `^7.0.2` |
| **Database & Auth** | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | `^2.100.1` / `^0.10.0` |
| **Validation** | Zod | `^4.6.7` |
| **AI Providers** | Google Gemini (`gemini-3.5-flash-lite`), Groq (`openai/gpt-oss-120b`) | REST API |
| **Payments** | Razorpay Orders, Checkout, Refunds & Webhooks | REST API + HMAC-SHA256 |
| **CLI & Tooling** | Supabase CLI (`supabase`), `@types/node`, `@types/react` | `^3.5.0`, `^26.6.11`, `^19.3.3` |
| **Hosting** | Vercel (`vercel.json` with `"framework": "nextjs"`) | — |

---

## 10. System Architecture & Key Workflows

### High-Level System Architecture

```mermaid
flowchart TB
  User["Authenticated User / Customer / Client"] --> NextApp["Next.js 16 App Router (SSR + Server Actions)"]
  NextApp --> Proxy["proxy.ts (Session Refresh & Route Protection)"]
  NextApp --> WorkspaceCtx["getActiveBusinessContext() + Module Registry"]
  WorkspaceCtx --> SupabaseSSR["Supabase SSR Client (User JWT + RLS)"]
  SupabaseSSR --> Postgres[("Supabase PostgreSQL (53 Tables, 110+ RLS Policies, RPCs)")]
  NextApp --> AIProvider["AI Provider Layer (lib/assistant/provider.ts)"]
  AIProvider -->|"Primary"| Gemini["Google Gemini (gemini-3.5-flash-lite)"]
  AIProvider -->|"Fallback"| Groq["Groq (openai/gpt-oss-120b)"]
  NextApp --> RazorpayAPI["Razorpay REST API (Orders & Refunds)"]
  RazorpayWebhook["Razorpay Webhooks"] --> WebhookRoute["/api/payments/razorpay/webhook"]
  Cron["Scheduled Cron"] --> CronRoute["/api/cron/business-insights"]
  WebhookRoute --> AdminClient["Supabase Admin Client (Service Role)"]
  CronRoute --> AdminClient
  AdminClient --> Postgres
```

### E-commerce Checkout & Payment Synchronization Workflow

```mermaid
sequenceDiagram
  actor Customer
  participant Store as "/store/[slug]"
  participant RPC as "Supabase RPC (place_storefront_order)"
  participant RZP as "Razorpay API"
  participant Webhook as "/api/payments/razorpay/webhook"
  participant DB as "PostgreSQL (orders & payment_transactions)"

  Customer->>Store: Submit cart & shipping details
  Store->>RPC: Validate stock, shipping & create order + transaction
  RPC-->>Store: Order & Transaction IDs
  Store->>RZP: Create Razorpay Order (receipt + notes)
  RZP-->>Store: razorpay_order_id
  Customer->>RZP: Complete Checkout (UPI / Card / Netbanking)
  RZP-->>Store: Payment signature returned to client
  RZP->>Webhook: POST payment.captured / order.paid (x-razorpay-signature)
  Webhook->>Webhook: Verify HMAC-SHA256 signature
  Webhook->>DB: record_payment_transaction_status RPC
  DB-->>Webhook: Order marked paid & transaction succeeded
```

---

## 11. Database Architecture

Orbis runs on **Supabase PostgreSQL** with **43 sequential migrations** (`supabase/migrations/20261208202000` through `20261210220000`), defining **53 `public` tables**, **42 `public` triggers** (plus `auth.users.on_auth_user_created`), **110 `public` RLS policies**, and **3 `storage.objects` policies**.

### Major Domain Tables

- **Multi-Tenancy & Access:** `businesses`, `business_members`, `business_modules`, `team_invitations`, `profiles`
- **Core Commerce & Inventory:** `customers`, `products`, `orders`, `order_items`, `inventory_movements`
- **Services & Consulting:** `services`, `appointments`, `engagements`, `engagement_tasks`, `engagement_invoices`, `invoice_payments`
- **Marketing & Creative Agency:** `campaigns`, `campaign_tasks`, `creative_deliverables`, `deliverable_revisions`, `deliverable_reviews`, `content_calendar_posts`, `campaign_channel_metrics`
- **Manufacturing & Restaurant Operations:** `bill_of_materials`, `bom_items`, `production_orders`, `production_consumptions`, `quality_inspections`, `suppliers`, `purchase_orders`, `purchase_order_items`, `production_cost_entries`, `workers`, `machines`, `work_assignments`, `dining_tables`, `table_reservations`, `kitchen_tickets`, `restaurant_service_configs`, `kitchen_wastage_logs`
- **E-commerce & Payments:** `storefront_configs`, `shipping_methods`, `shipments`, `order_returns`, `payment_gateway_configs`, `payment_transactions`
- **AI & Insights:** `business_insight_reports`, `business_insights`, `business_insight_actions`

### Key Database Safeguards & Functions

- **Atomic Transactional RPCs:** `create_business_workspace`, `place_storefront_order`, `create_order_return`, `record_payment_transaction_status`, `generate_business_insight_report`, and recipe-based stock deduction RPCs.
- **Database-Level Integrity:** Double-booking prevention on `appointments` and `table_reservations`, `orders` total amount constraints, `payment_gateway_provider` enum (`sandbox`, `razorpay`), and cascade/cleanup logic on workspace deletion.
- **Row Level Security:** Every business-scoped table checks membership in `business_members` for `auth.uid()`, preventing cross-workspace reads or writes even if an ID is guessed.

---

## 12. Authentication & Authorization Flow

```mermaid
flowchart TD
  Req["Incoming Request"] --> Proxy["proxy.ts (Supabase SSR Middleware)"]
  Proxy -->|"Protected route & no user"| Login["Redirect to /login"]
  Proxy -->|"Auth route & authenticated"| Dash["Redirect to /dashboard"]
  Login -->|"Email/Password or OAuth"| Callback["/auth/callback"]
  Callback -->|"Authenticated"| CheckMem{"Has business_members?"}
  CheckMem -->|"No"| Onboard["/onboarding (Create Business or Accept Invite)"]
  CheckMem -->|"Yes"| ResolveCookie{"Valid orbis-active-business cookie?"}
  ResolveCookie -->|"Yes"| ActiveDash["Load Active Workspace Dashboard"]
  ResolveCookie -->|"Multiple & none selected"| SelectWS["Select or Default Workspace"]
  Onboard -->|"Create Business RPC"| ActiveDash
  Onboard -->|"Accept Invitation (/invite)"| ActiveDash
```

- **`proxy.ts`:** Refreshes Supabase SSR cookies on every request and protects `/dashboard/:path*` and `/onboarding/:path*`.
- **Workspace & Module Guard:** Dashboard pages and Server Actions call `getActiveBusinessContext(moduleKey?)` to enforce membership, role authorization (`owner` / `admin` / `member`), and module availability.

---

## 13. API Routes, Server Actions & Integrations

### HTTP API Routes (`app/api/` & `app/auth/`)

| Endpoint | Method | Purpose | Auth / Verification |
| :--- | :--- | :--- | :--- |
| `/api/cron/business-insights` | `POST` | Generates daily `generate_business_insight_report` + AI prioritization for all businesses with `insights` enabled. | `Authorization: Bearer <CRON_SECRET>` using `crypto.timingSafeEqual`. |
| `/api/payments/razorpay/webhook` | `POST` | Synchronizes Razorpay payment captures, failures, and refunds with `payment_transactions` and `orders`. | `x-razorpay-signature` HMAC-SHA256 verification using `RAZORPAY_WEBHOOK_SECRET`. |
| `/auth/callback` | `GET` | Exchanges Supabase auth code for a session cookie and redirects to onboarding or dashboard. | Supabase PKCE / OAuth callback verification. |

### Server Actions & Public Routes

- **Server Actions:** All dashboard mutations (`app/dashboard/*/actions.ts`) run as Next.js Server Actions with `"use server"`, Zod input validation (`lib/validations/*.ts`), `getActiveBusinessContext` authorization, and `revalidatePath`.
- **Public Customer/Client Routes:**
  - `/store/[slug]`: Public E-commerce storefront and checkout.
  - `/review/[token]`: Token-scoped external client review and approval portal for agency deliverables.
  - `/invite`: Team invitation acceptance flow.

---

## 14. Razorpay Payment Integration & Webhook Handling

Implemented in `lib/payments/razorpay.ts` and `app/api/payments/razorpay/webhook/route.ts`:

- **Supported Providers (`payment_gateway_provider` enum):** `razorpay` and `sandbox` (built-in test gateway). Stripe has been completely removed from both application code and database enums.
- **Order Creation:** `createRazorpayOrder` calls `https://api.razorpay.com/v1/orders` with Basic Auth (`RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`), converting amounts to subunits (`Math.round(amount * 100)`) and attaching `business_id`, `order_id`, and `transaction_id` in `notes`.
- **Signature Verification:** Checkout signatures and webhook payloads are verified with HMAC-SHA256 and `timingSafeEqual`.
- **Handled Webhook Events:**
  - `payment.captured`, `order.paid` → marks transaction `succeeded` via `record_payment_transaction_status` RPC.
  - `payment.failed` → marks transaction `failed` with Razorpay's `error_description` / `error_reason`.
  - `refund.created`, `refund.processed` → calculates cumulative refunded delta and updates status to `partially_refunded` or `refunded`.
- **Test Mode Support:** Supports Razorpay Test Mode (`rzp_test_...`) including UPI test flows (`success@razorpay`, `failure@razorpay`) and test cards, as well as the built-in Sandbox gateway when Razorpay keys are not used.

---

## 15. Supabase Integration

- **Clients (`lib/supabase/`):**
  - `client.ts`: Browser client via `@supabase/ssr` (`createBrowserClient`).
  - `server.ts`: Server Component / Server Action client reading Next.js `cookies()`.
  - `admin.ts`: Service-role client (`SUPABASE_SERVICE_ROLE_KEY`, `server-only`) used strictly for trusted backend operations such as webhook processing and cron insight generation.
  - `env.ts`: Validates required Supabase URL and anon key environment variables.
- **Features Used:** Supabase Auth (email/password, session cookies), PostgreSQL (53 tables, enums, triggers, RPCs), Row Level Security (110+ policies), and Supabase Storage (creative deliverables & asset uploads).

---

## 16. Project Folder Structure

```text
orbis/
├── app/
│   ├── (auth)/                   # Login and signup routes
│   ├── api/
│   │   ├── cron/business-insights/ # Daily automated insight report endpoint
│   │   └── payments/razorpay/webhook/ # Razorpay HMAC-verified webhook handler
│   ├── auth/callback/            # Supabase OAuth / email auth callback
│   ├── dashboard/                # Protected multi-industry workspace routes
│   │   ├── [section]/            # Dynamic fallback / section handling
│   │   ├── appointments/         # Services: appointment booking & scheduling
│   │   ├── bom/                  # Manufacturing & Restaurant: Bills of Materials / Recipes
│   │   ├── campaign-analytics/   # Agency: channel metrics & ROAS
│   │   ├── campaign-tasks/       # Agency: campaign task tracking
│   │   ├── campaigns/            # Agency: client marketing campaigns
│   │   ├── command-center/       # AI Command Center chat & context actions
│   │   ├── content-calendar/     # Agency: scheduled content planner
│   │   ├── customers/            # Shared CRM & customer history
│   │   ├── deliverables/         # Agency: creative assets & revision history
│   │   ├── ecommerce-analytics/  # E-commerce: store KPIs & LTV
│   │   ├── engagements/          # Consulting: client engagements
│   │   ├── fulfillment/          # E-commerce: packing, carriers & shipments
│   │   ├── insights/             # AI Insights & owner action approvals
│   │   ├── inventory/            # Stock, Kitchen Stock, movements & alerts
│   │   ├── invoices/             # Consulting: multi-invoice & payment tracking
│   │   ├── kitchen/              # Legacy route redirecting to unified Orders
│   │   ├── modules/              # Workspace module configuration
│   │   ├── orders/               # Unified orders (Retail, Restaurant, E-commerce)
│   │   ├── payments/             # Gateway config, transactions & refunds
│   │   ├── procurement/          # Suppliers & purchase orders
│   │   ├── production/           # Manufacturing: production orders
│   │   ├── production-costing/   # Manufacturing: material, labor & overhead costs
│   │   ├── products/             # Catalog (Products / Menu Items / Ingredients)
│   │   ├── quality-control/      # Manufacturing: QC inspections & defect rates
│   │   ├── restaurant-analytics/ # Restaurant: sales, food cost & wastage
│   │   ├── restaurant-services/  # Restaurant: dine-in, takeaway & delivery config
│   │   ├── returns/              # E-commerce: return requests & restocking
│   │   ├── services/             # Services: service catalog
│   │   ├── settings/             # General settings, workspace info & Danger Zone
│   │   ├── storefront/           # E-commerce: public store & shipping settings
│   │   ├── tables/               # Restaurant: floor layout & reservations
│   │   ├── tasks/                # Consulting: engagement tasks
│   │   ├── team/                 # Team roster, invitations & roles
│   │   ├── workforce-machines/   # Manufacturing: operators & machine availability
│   │   └── workspaces/new/       # Create additional workspaces
│   ├── invite/                   # Team invitation acceptance route
│   ├── onboarding/               # Owner business creation & invite onboarding
│   ├── review/                   # External client deliverable review portal
│   ├── store/                    # Public E-commerce storefront (/store/[slug])
│   ├── layout.tsx & page.tsx     # Root layout and public landing page
├── components/                   # Modular UI components grouped by domain
├── lib/
│   ├── assistant/provider.ts     # Gemini primary + Groq fallback LLM client
│   ├── insights/report.ts        # Insight Zod schemas & AI prioritization
│   ├── modules/registry.ts       # Module definitions & availability rules
│   ├── payments/razorpay.ts      # Razorpay REST & HMAC verification helpers
│   ├── supabase/                 # Browser, server, admin & env helpers
│   ├── validations/              # 16 domain-specific Zod validation modules
│   ├── business-workspace.ts     # Active workspace & cookie resolution
│   ├── inventory-alerts.ts       # Shared low-stock / out-of-stock calculations
│   ├── onboarding-tour.ts        # Industry-adaptive interactive tour definitions
│   └── team-invitations.ts       # Invitation helpers
├── supabase/
│   └── migrations/               # 43 sequential PostgreSQL migrations
├── types/                        # Generated Supabase & domain TypeScript types
├── proxy.ts                      # Next.js request proxy for Supabase Auth
├── package.json                  # Dependencies and scripts
└── vercel.json                   # Vercel Next.js framework configuration
```

---

## 17. Installation & Local Development

### Prerequisites

- Node.js 20+ and `npm`
- A Supabase project (cloud or local Supabase CLI)
- Optional: Google Gemini / Groq API keys for AI Command Center, and Razorpay Test Mode keys for live gateway checkout

### Steps

```bash
# 1. Clone the repository
git clone <your-repository-url>
cd orbis

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
# Populate .env.local with your Supabase, AI, Cron, and Razorpay values

# 4. Run TypeScript check
npm run typecheck

# 5. Start the development server
npm run dev
```

Open `http://localhost:3000` to view the landing page, sign up, and enter onboarding.

### Production Verification Commands

```bash
npm run typecheck   # Runs tsc --noEmit
npm run build       # Runs next build
npm run start       # Starts the production server
```

---

## 18. Environment Variables

Defined in `.env.example`. **Never commit `.env` or `.env.local` to version control.**

| Variable | Required | Scope | Description & Example Placeholder |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public / Server | Your Supabase project URL (`https://your-project-ref.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public / Server | Your Supabase project anonymous/publishable key (`your-supabase-anon-key`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (Webhooks/Cron) | Server-only | Supabase service role key for admin RPCs in webhooks and cron (`your-supabase-service-role-key`). |
| `CRON_SECRET` | Yes (Cron) | Server-only | Random secret protecting `POST /api/cron/business-insights` (`your-random-cron-secret`). |
| `GEMINI_API_KEY` | Recommended | Server-only | Google AI Studio API key for primary `gemini-3.5-flash-lite` assistant (`your-gemini-api-key`). |
| `GROQ_API_KEY` | Optional | Server-only | Groq API key for automatic `openai/gpt-oss-120b` fallback (`your-groq-api-key`). |
| `RAZORPAY_KEY_ID` | Optional (E-commerce) | Server / Checkout | Razorpay Key ID—use `rzp_test_...` for Test Mode (`rzp_test_your_key_id`). |
| `RAZORPAY_KEY_SECRET` | Optional (E-commerce) | Server-only | Razorpay Key Secret matching the Key ID (`your-razorpay-key-secret`). |
| `RAZORPAY_WEBHOOK_SECRET` | Optional (E-commerce) | Server-only | Webhook signing secret configured in Razorpay Dashboard (`your-razorpay-webhook-secret`). |

---

## 19. Database Setup & Migrations

All schema definitions, RLS policies, triggers, and RPCs live in `supabase/migrations/` (43 migration files from `20261208202000_initial_business_schema.sql` to `20261210220000_services_remove_retail_modules.sql`).

```bash
# Link to your remote Supabase project
npx supabase link --project-ref <your-project-ref>

# Push all pending migrations to the linked database
npx supabase db push

# Verify local and remote migration history match
npx supabase migration list --remote
```

> **Note:** If deploying against an existing Supabase database that was provisioned manually, baseline already-applied migrations with `npx supabase migration repair --status applied <version>` before running `db push` rather than resetting data.

---

## 20. Deployment on Vercel

1. **Connect Repository:** Import the repository into Vercel with the project root set to the repository root (`vercel.json` specifies `{ "framework": "nextjs" }`).
2. **Configure Environment Variables:** Add all required variables from Section 18 in **Vercel Project Settings → Environment Variables**.
3. **Configure Razorpay Webhook:**
   - Endpoint URL: `https://<your-domain>/api/payments/razorpay/webhook`
   - Secret: Match `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`
4. **Configure Daily Insights Cron (Optional):** Schedule an authenticated `POST` request to `https://<your-domain>/api/cron/business-insights` with header `Authorization: Bearer <CRON_SECRET>`.
5. **Deploy:** Push to your production branch; Vercel runs `npm run build` (`next build`).

---

## 21. Security Considerations & Error Handling

- **Row Level Security (RLS):** Enabled across business-scoped tables so database queries executed with the user's Supabase JWT cannot access other workspaces.
- **Server-Only Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET` are never exposed to client bundles (`import "server-only"` enforced in sensitive `lib/` modules).
- **Constant-Time Secret Comparison:** `crypto.timingSafeEqual` is used for both `CRON_SECRET` Bearer verification and Razorpay webhook signature verification.
- **Schema Validation:** All Server Actions and AI provider responses are validated with Zod before execution or persistence.
- **AI Guardrails:** Context payloads are filtered by enabled workspace modules (`filterAssistantContext`), and system prompts explicitly treat context and user inputs as untrusted data.
- **Sanitized Errors:** Server Actions and AI failure handlers log minimal diagnostic codes server-side and return user-friendly messages without leaking stack traces or credentials.

---

## 22. Screenshots

> **Note:** Replace the placeholders below with actual screenshots captured from your running Orbis instance before final submission.

| Screen | Placeholder |
| :--- | :--- |
| **Landing Page (`/`)** | `![Orbis Landing Page](docs/screenshots/landing-page.png)` |
| **Onboarding & Workspace Switcher** | `![Orbis Onboarding](docs/screenshots/onboarding.png)` |
| **Industry Dashboard Overview (`/dashboard`)** | `![Orbis Dashboard Overview](docs/screenshots/dashboard-overview.png)` |
| **AI Command Center (`/dashboard/command-center`)** | `![Orbis AI Command Center](docs/screenshots/ai-command-center.png)` |
| **Restaurant Tables & Unified Orders** | `![Orbis Restaurant Operations](docs/screenshots/restaurant-orders.png)` |
| **E-commerce Storefront & Razorpay Checkout** | `![Orbis Storefront Checkout](docs/screenshots/ecommerce-checkout.png)` |

---

## 23. Future Improvements & Known Limitations

Based on the current codebase:

- **Automated Test Suite:** `package.json` currently defines `typecheck` (`tsc --noEmit`) and `build` (`next build`), but does not yet include an automated unit, integration, or Playwright E-commerce/UI test suite.
- **Insights Module Availability Check:** In `lib/modules/registry.ts`, `isModuleAvailable` currently gates the `insights` sidebar entry on Retail, Services, Consulting, or Agency module combinations, whereas `generatedReportSchema` (`lib/insights/report.ts`) and the SQL RPC already define Manufacturing, Restaurant, and E-commerce insight kinds. Aligning `isModuleAvailable` for those three industries will surface their Insights UI directly when enabled.
- **Campaign Analytics Data Source:** `campaign-analytics` supports manual channel metric entry (`impressions`, `reach`, `clicks`, `conversions`, `spend`, `ROAS`); automated OAuth syncing from external ad platforms (Meta Ads, Google Ads) is a future enhancement.
- **Multi-Currency Support:** Default currency across storefronts, orders, and reporting RPCs is currently standardized to `INR` (`₹`). Per-workspace configurable currency selection is a future enhancement.
- **Email Delivery Configuration:** Team invitations rely on Supabase Auth / invitation records; production deployments should configure a custom SMTP provider in Supabase Auth for reliable external email delivery.

---

## 24. Conclusion

Orbis demonstrates how a single multi-tenant Next.js and Supabase architecture can adapt cleanly across eight distinct business verticals without sacrificing data isolation, code reuse, or operational depth. By combining industry-aware module provisioning, transactional PostgreSQL RPCs, Razorpay payment synchronization, and a grounded dual-provider AI layer, Orbis provides a scalable foundation for modern multi-industry business management.
