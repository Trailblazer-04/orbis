
# Orbis

**AI-Powered, Multi-Industry Business Operations & Management Platform**

Orbis is a full-stack, multi-tenant SaaS platform built with Next.js 16, React 19, TypeScript, and Supabase. It brings business operations, team collaboration, financial tracking, analytics, and AI-assisted decision-making into a single platform.

Unlike traditional business management software that forces every organization into the same generic dashboard, Orbis adapts its workspace modules, workflows, terminology, and AI context to the selected industry.

Orbis currently supports seven defined industry verticals — **Retail, Restaurant / Food Service, Services, Consulting, Marketing & Creative Agencies, Manufacturing, and E-commerce** — along with a flexible **Other** category.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Problem Statement & Motivation](#2-problem-statement--motivation)
3. [Vision & Key Objectives](#3-vision--key-objectives)
4. [Major Features & Capabilities](#4-major-features--capabilities)
5. [Industry-Specific Functionality](#5-industry-specific-functionality)
6. [AI Command Center & Insights Engine](#6-ai-command-center--insights-engine)
7. [Core Modules](#7-core-modules)
8. [Multi-Workspace Architecture & Role-Based Access Control](#8-multi-workspace-architecture--role-based-access-control)
9. [Technology Stack](#9-technology-stack)
10. [System Architecture & Key Workflows](#10-system-architecture--key-workflows)
11. [Database Architecture](#11-database-architecture)
12. [Authentication & Authorization Flow](#12-authentication--authorization-flow)
13. [API Routes, Server Actions & Integrations](#13-api-routes-server-actions--integrations)
14. [Razorpay Payment Integration & Webhook Handling](#14-razorpay-payment-integration--webhook-handling)
15. [Supabase Integration](#15-supabase-integration)
16. [Project Folder Structure](#16-project-folder-structure)
17. [Installation & Local Development](#17-installation--local-development)
18. [Environment Variables](#18-environment-variables)
19. [Database Setup & Migrations](#19-database-setup--migrations)
20. [Deployment on Vercel](#20-deployment-on-vercel)
21. [Security Considerations & Error Handling](#21-security-considerations--error-handling)
22. [Screenshots](#22-screenshots)
23. [Future Improvements & Known Limitations](#23-future-improvements--known-limitations)
24. [Conclusion](#24-conclusion)

---

## 1. Overview

Orbis unifies everyday business operations, team collaboration, financial tracking, and AI-powered insights under one multi-workspace architecture.

A single authenticated user can own a business, join multiple other businesses as an administrator or member, and switch between workspaces seamlessly using a persistent HTTP-only active-workspace cookie (`orbis-active-business`).

### Key Architectural Highlights

- **Industry-Adaptive Workspaces:** Selecting an industry automatically provisions the relevant modules through `business_modules`. Navigation, forms, KPIs, and AI context adapt to the business without duplicating the shared application infrastructure.
- **Multi-Tenant Architecture:** Users can belong to multiple businesses with separate roles and permissions.
- **Strict Tenant Isolation:** Business-scoped database access is protected through Supabase Row Level Security (RLS), membership validation, and server-side workspace resolution using `getActiveBusinessContext`.
- **AI-Powered Operations:** A dual-provider AI layer combines deterministic PostgreSQL insight generation with natural-language business assistance using Google Gemini and Groq.
- **End-to-End E-commerce:** Public storefronts, stock-validated checkout, Razorpay integration, webhook synchronization, refunds, and a built-in Sandbox payment gateway.
- **Transactional Workflows:** Critical business operations use PostgreSQL functions and database-level safeguards to maintain consistency across related records.

---

## 2. Problem Statement & Motivation

Small and medium-sized businesses rarely fit into one operational template.

Different industries have fundamentally different requirements:

- A **retail business** needs product catalogs, SKU tracking, inventory management, and sales reporting.
- A **restaurant** needs table management, kitchen workflows, recipe-based ingredient deduction, and food-cost tracking.
- A **consulting firm** needs client engagements, task ownership, project deadlines, and invoice tracking.
- A **manufacturing business** needs Bills of Materials (BOM), production orders, procurement, and quality control.
- A **marketing agency** needs campaign management, creative deliverables, content scheduling, and client approvals.
- An **e-commerce business** needs online storefronts, payment processing, fulfillment, returns, and shipment tracking.

Using separate tools for these operations leads to fragmented data, inconsistent permissions, and increased subscription costs.

On the other hand, generic all-in-one platforms often overwhelm users with irrelevant features.

Orbis addresses this problem through a **shared multi-tenant foundation combined with industry-specific operational modules**.

The platform reuses core infrastructure such as authentication, workspaces, customers, payments, inventory, and AI while activating the workflows relevant to each business.

---

## 3. Vision & Key Objectives

- **Adaptive by Default:** Automatically configure the workspace based on the selected industry instead of requiring users to manually assemble their dashboards.
- **Single Source of Truth:** Connect customers, orders, inventory, payments, tasks, and analytics through a shared relational database.
- **Actionable AI:** Generate business recommendations using verified database evidence rather than relying on ungrounded LLM-generated metrics.
- **Multi-Tenant Security:** Allow users to participate in multiple businesses while maintaining strict data isolation.
- **Operational Automation:** Use transactional database functions to keep related business operations consistent.
- **Scalable Architecture:** Support additional industries and modules without rebuilding the shared application foundation.

---

## 4. Major Features & Capabilities

- **Public Landing Page (`/`):** Dark-themed SaaS landing experience showcasing supported industries, platform capabilities, and authentication entry points.
- **Flexible Onboarding (`/onboarding`):** Users can create a business, accept an existing workspace invitation, or do both using one account.
- **Industry-Adaptive Setup:** Newly created workspaces automatically receive the appropriate modules and an industry-specific interactive onboarding tour.
- **Multi-Workspace Switching:** Switch between businesses the user owns or has joined, with role information displayed for each workspace.
- **Business Settings (`/dashboard/settings`):** Manage business profile information, inspect workspace members, and access owner-only workspace deletion.
- **Team Management (`/dashboard/team`):** Invite members, manage pending invitations, update roles, and remove members.
- **Role-Based Permissions:** Distinguish between owners, administrators, and regular members.
- **INR-First Currency Support:** The default currency is INR (₹) across storefronts, orders, invoices, and reporting.

### Landing Page

![Orbis Landing Page](docs/screenshots/landing-page.png)

### Onboarding

![Orbis Flexible Onboarding](docs/screenshots/onboarding.png)

### Guided Tour

![Orbis Interactive Workspace Tour](docs/screenshots/workspace-tour.png)

---

## 5. Industry-Specific Functionality

Orbis automatically adapts its workspace modules and workflows to the selected business industry.

| Industry | Operational Modules | Key Workflows |
|---|---|---|
| **Retail** | Overview, Customers, Products, Inventory, Orders, Insights, Command Center | Product catalogs, SKU tracking, low-stock alerts, sales trends, manual orders, and stock movement history. |
| **Restaurant / Food Service** | Overview, Customers, Products, Inventory, BOM, Procurement, Orders, Tables, Restaurant Services, Restaurant Analytics, Insights, Command Center | Dine-in, takeaway and delivery, table reservations, kitchen order flow, recipe-based ingredient deduction, and wastage tracking. |
| **Services** | Overview, Customers, Services, Appointments, Insights, Command Center | Service catalogs, employee-assigned appointments, booking conflict prevention, and customer appointment history. |
| **Consulting** | Overview, Customers, Engagements, Tasks, Invoices, Insights, Command Center | Client management, project engagements, task assignments, deadlines, multiple invoices, and payment tracking. |
| **Marketing & Creative Agencies** | Overview, Customers, Campaigns, Campaign Tasks, Deliverables, Content Calendar, Campaign Analytics, Insights, Command Center | Multi-channel campaigns, budgets, creative deliverables, revision history, client approvals, content scheduling, and campaign analytics. |
| **Manufacturing** | Overview, Products, Inventory, BOM, Production, Quality Control, Procurement, Production Costing, Workforce & Machines, Insights, Command Center | Raw material management, production orders, BOM consumption, quality inspections, supplier purchase orders, and production costing. |
| **E-commerce** | Overview, Customers, Products, Inventory, Orders, Storefront, Fulfillment, Returns, Payments, E-commerce Analytics, Insights, Command Center | Public storefronts, stock-validated checkout, Razorpay payments, shipment tracking, returns, refunds, and store analytics. |
| **Other** | Shared business modules and additional configurable functionality | General business operations with a flexible foundation for different business requirements. |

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

Orbis separates **business fact computation** from **AI-generated explanations and prioritization**.

This design ensures that important business metrics originate from database calculations rather than being invented by an LLM.

### 6.1 AI Command Center (`/dashboard/command-center`)

The AI Command Center provides a natural-language interface for users to interact with their business data.

Key capabilities:

- **Workspace-Aware Context:** Resolves the active workspace through `getActiveBusinessContext("command-center")`.
- **Industry-Aware Intelligence:** Includes relevant information about services, appointments, consulting, agencies, manufacturing, restaurants, and e-commerce.
- **Module-Based Context Filtering:** `filterAssistantContext` removes information belonging to disabled modules before sending context to an AI provider.
- **Input Validation:** Uses Zod to validate user questions and conversation history.
- **Prompt Injection Protection:** System instructions treat both business context and user messages as untrusted data.
- **Revenue Accuracy:** Distinguishes between ordered revenue and collected revenue.

![Orbis AI Command Center](docs/screenshots/ai-command-center.png)

### 6.2 Dual-Provider LLM Integration

Implemented in `lib/assistant/provider.ts`.

**1. Primary Provider — Google Gemini**

- Model: `gemini-3.5-flash-lite`
- Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent`
- Authentication: `GEMINI_API_KEY`
- Temperature: `0.2`
- Maximum output tokens: `700`
- Timeout: 18 seconds

**2. Fallback Provider — Groq**

- Model: `openai/gpt-oss-120b`
- Endpoint: `https://api.groq.com/openai/v1/chat/completions`
- Authentication: `GROQ_API_KEY`
- Temperature: `0.2`
- Maximum output tokens: `700`
- Timeout: 18 seconds

**Fallback Mechanism**

If Gemini is unavailable, unconfigured, times out, or returns an unsuccessful or invalid response, Orbis automatically attempts the Groq provider.

If both providers fail, sanitized error information is returned without exposing credentials or internal stack traces.

### 6.3 Business Insights Engine (`/dashboard/insights`)

The Insights Engine generates structured business recommendations using real workspace data.

**Evidence Generation**

The PostgreSQL RPC:

`generate_business_insight_report(p_business_id)`

computes structured business insights and recommended actions directly from database records.

The returned data is validated using `generatedReportSchema` in `lib/insights/report.ts`.

**AI Prioritization**

`prioritizeInsightReport` sends computed insight summaries to the AI provider and requests a structured `priorityOrder` response.

If the AI provider is unavailable or returns invalid JSON, Orbis falls back to rules-based prioritization.

**Action Approval Workflow**

- Owners and administrators can generate insight reports.
- Only workspace owners can approve or reject suggested actions.

**Automated Daily Generation**

The endpoint `POST /api/cron/business-insights` generates daily reports for businesses with the Insights module enabled.

![Orbis Insights & Actions](docs/screenshots/insights.png)

---

## 7. Core Modules

Orbis uses shared modules wherever possible, allowing different industries to reuse common business functionality.

| Module | Description |
|---|---|
| **Overview** | Business KPIs, sales charts, recent activity, and inventory alerts. |
| **Customers** | Customer directory, contact details, order history, returns, and appointment summaries. |
| **Products** | Product catalog supporting retail goods, menu items, ingredients, prepared components, and raw materials. |
| **Inventory** | Stock quantities, low-stock thresholds, wastage tracking, and inventory movement history. |
| **Orders** | Order creation, status transitions, payment synchronization, and industry-specific order workflows. |
| **Payments** | Razorpay and Sandbox gateway configuration, transaction records, webhook synchronization, and refunds. |
| **Team** | Workspace members, invitations, role updates, and member management. |
| **Workspaces** | Workspace creation, switching, settings, and deletion. |
| **Services & Appointments** | Service catalogs, employee assignments, and appointment scheduling. |
| **Engagements & Tasks** | Consulting projects, task assignments, deadlines, and progress updates. |
| **Campaigns & Deliverables** | Agency campaign management, creative files, revisions, and external client reviews. |
| **BOM & Production** | Manufacturing and restaurant recipes, production orders, and material consumption. |
| **Quality Control** | Production inspection, accepted quantities, rejected quantities, and rework tracking. |
| **Procurement** | Supplier management and purchase orders. |
| **Fulfillment & Returns** | Shipment tracking, return requests, inventory restoration, and refund workflows. |
| **Analytics** | Industry-specific revenue and operational dashboards. |
| **AI Command Center** | Natural-language business assistance. |
| **Insights** | Structured business reports, recommended actions, and prioritization. |

---

## 8. Multi-Workspace Architecture & Role-Based Access Control

Orbis supports a many-to-many relationship between `auth.users` and `businesses` through the `business_members` table.

A user can own one workspace, join several others, or manage multiple businesses under one account.

### Workspace Roles

| Role | Permissions |
|---|---|
| **Owner** | Full workspace control, business deletion, member role management, payment configuration, and insight action approvals. |
| **Admin** | Operational management, business profile updates, member invitations within permission rules, and insight generation. |
| **Member** | Access to workspace data and permitted operational updates, including scoped task or kitchen-status updates. |

### Active Workspace Resolution

Implemented in `lib/business-workspace.ts`.

The `getActiveBusinessContext(requiredModule?)` function:

1. Authenticates the current user using `supabase.auth.getUser()`.
2. Reads the `orbis-active-business` HTTP-only cookie.
3. Validates that the selected business belongs to the user's actual memberships in `business_members`.
4. Falls back to available memberships when no valid active workspace is selected.
5. Loads enabled module keys from `business_modules`.
6. Checks module availability through `lib/modules/registry.ts` when a required module is specified.
7. Returns the active business context, membership role, and enabled modules.

This prevents users from accessing another workspace simply by modifying a business ID in a request or cookie.

### Workspaces & Team Collaboration

![Orbis Multi-Workspace Switcher](docs/screenshots/workspaces.png)

![Orbis Team Management](docs/screenshots/team-management.png)

![Orbis Team Invitation](docs/screenshots/team-invitation.png)

---

## 9. Technology Stack

The following versions are based on the project's package configuration.

| Layer | Technology | Version / Details |
|---|---|---|
| **Framework** | Next.js App Router | `^16.5.1` |
| **UI Library** | React & React DOM | `^19.3.1` |
| **Language** | TypeScript | `^7.0.2` |
| **Database** | Supabase PostgreSQL | Managed PostgreSQL |
| **Authentication** | Supabase Auth | SSR session management |
| **Supabase SDK** | `@supabase/supabase-js` | `^2.100.1` |
| **Supabase SSR** | `@supabase/ssr` | `^0.10.0` |
| **Validation** | Zod | `^4.6.7` |
| **AI Providers** | Google Gemini & Groq | REST APIs |
| **Payments** | Razorpay | Orders, Checkout, Refunds, Webhooks |
| **Security** | HMAC-SHA256 | Payment and webhook verification |
| **Tooling** | Supabase CLI | `^3.5.0` |
| **Hosting** | Vercel | Next.js deployment |

---

## 10. System Architecture & Key Workflows

Orbis follows a **modular monolithic architecture** built around a single Next.js application and a shared Supabase backend.

Industry-specific modules are organized as logical business domains within the application. They are not independently deployed microservices.

### 10.1 High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Layer"]
        Browser["Web Browser"]
        Store["Public Storefront"]
        Review["Client Review Portal"]
        Invite["Invitation Acceptance"]
        Cron["Scheduled Cron Request"]
        Webhook["Razorpay Webhook"]
    end

    subgraph Next["Next.js 16 Application"]
        Proxy["proxy.ts<br/>Session Refresh & Route Protection"]

        subgraph App["Application & Business Logic"]
            Public["Public Routes"]
            Dashboard["Protected Dashboard"]
            Workspace["Workspace Context<br/>Membership & RBAC"]
            Modules["Industry Module Registry"]
            Actions["Server Actions<br/>Zod Validation"]
            API["API Route Handlers"]
        end

        subgraph Domains["Shared & Industry Business Domains"]
            Core["Core Operations<br/>Customers, Products, Orders, Inventory"]
            Industry["Industry Workflows<br/>Restaurant, Manufacturing,<br/>Consulting, Services, Agency, E-commerce"]
            Payments["Payment Processing"]
            Insights["Business Insights"]
            AI["AI Command Center"]
        end
    end

    subgraph Supabase["Supabase Platform"]
        Auth["Supabase Auth"]
        DB[("PostgreSQL Database")]
        RLS["Row Level Security Policies"]
        Storage["Supabase Storage"]
    end

    subgraph External["External Services"]
        Gemini["Google Gemini"]
        Groq["Groq"]
        Razorpay["Razorpay REST API"]
    end

    Browser --> Proxy
    Store --> Proxy
    Review --> Proxy
    Invite --> Proxy

    Proxy <--> Auth
    Proxy --> Public
    Proxy --> Dashboard

    Dashboard --> Workspace
    Workspace --> Modules
    Dashboard --> Actions

    Actions --> Core
    Actions --> Industry
    Actions --> Payments
    Actions --> Insights
    Actions --> AI

    Core --> DB
    Industry --> DB
    Payments --> DB
    Insights --> DB

    DB --- RLS
    Actions --> Storage

    AI --> Gemini
    AI --> Groq

    Payments <--> Razorpay

    Webhook --> API
    Cron --> API
    API --> DB
    API --> AI
```

**Architecture Notes**

- `proxy.ts` handles Supabase SSR session refresh and route protection.
- Dashboard pages and Server Actions resolve the active workspace before performing business operations.
- Industry modules are controlled through the module registry and workspace configuration.
- Normal authenticated database operations use the user's Supabase session and are subject to RLS.
- The service-role client is reserved for trusted backend operations such as webhook processing and scheduled insight generation.
- PostgreSQL RPCs execute critical transactional workflows.
- The AI provider receives filtered business context from the application. It does not directly access the database.

### 10.2 Multi-Tenant Workspace Architecture

```mermaid
flowchart TD
    User["Authenticated User"]

    User --> Memberships["Business Memberships"]

    Memberships --> BusinessA["Business A"]
    Memberships --> BusinessB["Business B"]
    Memberships --> BusinessC["Business C"]

    BusinessA --> RoleA["Owner"]
    BusinessB --> RoleB["Admin"]
    BusinessC --> RoleC["Member"]

    User --> Cookie["Active Workspace Cookie"]

    Cookie --> Context["getActiveBusinessContext()"]

    Context --> Validate["Validate User Membership"]
    Validate --> Modules["Load Enabled Modules"]
    Modules --> Permission["Check Role & Module Access"]

    Permission --> Dashboard["Workspace Dashboard"]

    Dashboard --> RLS["PostgreSQL RLS"]
    RLS --> Data["Business-Scoped Data"]
```

Each workspace maintains its own business records, members, module configuration, and operational data.

The active workspace cookie is only a workspace selector. Actual access is determined by validating the authenticated user's membership.

### 10.3 AI Command Center Architecture

```mermaid
flowchart TD
    User["User Question"]

    User --> Action["askBusinessAssistant()"]

    Action --> Context["Resolve Active Workspace"]

    Context --> ModuleCheck["Check Enabled Modules"]

    ModuleCheck --> Filter["filterAssistantContext()"]

    Filter --> Data["Verified Business Context"]

    Data --> Provider["getAssistantAnswer()"]

    Provider --> Gemini{"Gemini Available?"}

    Gemini -->|Yes| Answer["Generate Answer"]
    Gemini -->|No / Failure| Groq["Groq Fallback"]

    Groq --> Answer

    Answer --> Validate["Validate & Sanitize Response"]

    Validate --> UI["Return Answer to Dashboard"]
```

The AI layer uses business information already retrieved and filtered by the application. It does not receive unrestricted database access.

### 10.4 E-commerce Checkout & Payment Synchronization

```mermaid
sequenceDiagram
    actor Customer
    participant Store as Public Storefront
    participant RPC as PostgreSQL RPC
    participant RZP as Razorpay
    participant Webhook as Razorpay Webhook
    participant DB as PostgreSQL

    Customer->>Store: Submit cart and shipping details
    Store->>RPC: place_storefront_order()
    RPC->>DB: Validate stock and create order
    DB-->>RPC: Order and transaction records
    RPC-->>Store: Order and transaction IDs

    Store->>RZP: Create Razorpay order
    RZP-->>Store: Razorpay order ID

    Store-->>Customer: Open Razorpay Checkout
    Customer->>RZP: Complete payment
    RZP-->>Store: Checkout response

    RZP->>Webhook: Send payment event
    Webhook->>Webhook: Verify HMAC-SHA256 signature
    Webhook->>DB: record_payment_transaction_status()
    DB-->>Webhook: Updated transaction and order status
```

The checkout response is not treated as the final authority for payment state. The verified webhook updates the transaction and order records.

### 10.5 Automated Business Insights Workflow

```mermaid
flowchart TD
    Cron["Daily Scheduled Request"]

    Cron --> Verify["Verify CRON_SECRET"]

    Verify --> Businesses["Find Businesses with Insights Enabled"]

    Businesses --> RPC["generate_business_insight_report()"]

    RPC --> Evidence["Compute Structured Database Evidence"]

    Evidence --> Validate["Validate with Zod"]

    Validate --> AI["AI Prioritization"]

    AI --> Valid{"Valid AI Response?"}

    Valid -->|Yes| Prioritized["Apply AI Priority Order"]
    Valid -->|No| Rules["Use Rules-Based Prioritization"]

    Prioritized --> Save["Save Insight Report"]
    Rules --> Save

    Save --> Dashboard["Display Insights & Recommended Actions"]
```

---

## 11. Database Architecture

Orbis uses Supabase PostgreSQL as its primary relational database.

The current project documentation records:

- 43 sequential database migrations.
- 53 tables in the `public` schema.
- 42 triggers in the `public` schema, plus the authentication user-creation trigger.
- 110 RLS policies in the `public` schema.
- 3 storage object policies.

### Major Domain Tables

**Multi-Tenancy & Access**

- `businesses`
- `business_members`
- `business_modules`
- `team_invitations`
- `profiles`

**Core Commerce & Inventory**

- `customers`
- `products`
- `orders`
- `order_items`
- `inventory_movements`

**Services & Consulting**

- `services`
- `appointments`
- `engagements`
- `engagement_tasks`
- `engagement_invoices`
- `invoice_payments`

**Marketing & Creative Agency**

- `campaigns`
- `campaign_tasks`
- `creative_deliverables`
- `deliverable_revisions`
- `deliverable_reviews`
- `content_calendar_posts`
- `campaign_channel_metrics`

**Manufacturing & Restaurant Operations**

- `bill_of_materials`
- `bom_items`
- `production_orders`
- `production_consumptions`
- `quality_inspections`
- `suppliers`
- `purchase_orders`
- `purchase_order_items`
- `production_cost_entries`
- `workers`
- `machines`
- `work_assignments`
- `dining_tables`
- `table_reservations`
- `kitchen_tickets`
- `restaurant_service_configs`
- `kitchen_wastage_logs`

**E-commerce & Payments**

- `storefront_configs`
- `shipping_methods`
- `shipments`
- `order_returns`
- `payment_gateway_configs`
- `payment_transactions`

**AI & Insights**

- `business_insight_reports`
- `business_insights`
- `business_insight_actions`

### Key Database Safeguards & Functions

- **Atomic Transactional RPCs:** Functions such as `create_business_workspace`, `place_storefront_order`, `create_order_return`, `record_payment_transaction_status`, and `generate_business_insight_report` handle important business operations.
- **Database-Level Integrity:** Appointment and table reservation conflict prevention, order amount constraints, payment provider validation, and workspace deletion cleanup.
- **Row Level Security:** Business-scoped records enforce membership checks against `business_members` and the authenticated user.
- **Inventory Consistency:** Critical stock changes are recorded through database workflows and inventory movement records.

---

## 12. Authentication & Authorization Flow

Orbis uses Supabase Auth with Next.js server-side session management.

### Authentication Workflow

```mermaid
flowchart TD
    Request["Incoming Request"]

    Request --> Proxy["proxy.ts"]

    Proxy --> AuthCheck{"Authenticated?"}

    AuthCheck -->|No| Login["Login / Signup"]
    AuthCheck -->|Yes| Membership["Check Business Memberships"]

    Login --> Callback["/auth/callback"]

    Callback --> Membership

    Membership --> HasBusiness{"Has Membership?"}

    HasBusiness -->|No| Onboarding["/onboarding"]
    HasBusiness -->|Yes| Workspace["Resolve Active Workspace"]

    Onboarding --> Create["Create Business or Accept Invitation"]

    Create --> Workspace

    Workspace --> Validate["Validate Membership & Workspace Cookie"]

    Validate --> Dashboard["Load Dashboard"]

    Dashboard --> Guard["Check Role & Module Availability"]

    Guard --> Access["Allow Authorized Operation"]
```

### Authentication Components

- **`proxy.ts`:** Refreshes Supabase SSR session cookies and protects `/dashboard/:path*` and `/onboarding/:path*`.
- **`/auth/callback`:** Exchanges the Supabase authentication code for a session.
- **Workspace Guard:** Dashboard pages and Server Actions call `getActiveBusinessContext(moduleKey?)`.
- **Module Guard:** Ensures that users can only access modules enabled for the active workspace.
- **Role Authorization:** Checks owner, admin, and member permissions before protected operations.

---

## 13. API Routes, Server Actions & Integrations

### HTTP API Routes

| Endpoint | Method | Purpose | Authentication / Verification |
|---|---|---|---|
| `/api/cron/business-insights` | POST | Generates scheduled business insight reports and prioritization. | `CRON_SECRET` Bearer token verification. |
| `/api/payments/razorpay/webhook` | POST | Synchronizes payment captures, failures, and refunds. | Razorpay HMAC-SHA256 signature verification. |
| `/auth/callback` | GET | Exchanges the Supabase authentication code for a session. | Supabase PKCE / OAuth callback verification. |

### Server Actions

Dashboard mutations are implemented through Next.js Server Actions.

The general execution pattern is:

1. Validate input using Zod.
2. Resolve the active workspace.
3. Verify membership and role permissions.
4. Execute the database operation.
5. Revalidate affected application routes.
6. Return a structured success or error response.

### Public Routes

- `/store/[slug]`: Public e-commerce storefront and checkout.
- `/review/[token]`: External client review and approval portal for agency deliverables.
- `/invite`: Workspace invitation acceptance.

---

## 14. Razorpay Payment Integration & Webhook Handling

Razorpay is integrated through `lib/payments/razorpay.ts` and `app/api/payments/razorpay/webhook/route.ts`.

### Supported Payment Providers

The `payment_gateway_provider` enum supports:

- `razorpay`
- `sandbox`

Stripe has been removed from the payment implementation.

### Payment Order Creation

`createRazorpayOrder` communicates with:

`https://api.razorpay.com/v1/orders`

The integration:

- Uses Razorpay Basic Authentication.
- Converts amounts into currency subunits using `Math.round(amount * 100)`.
- Attaches `business_id`, `order_id`, and `transaction_id` as order notes.
- Uses the configured Razorpay credentials.

### Signature Verification

Checkout signatures and webhook signatures are verified using HMAC-SHA256 and `crypto.timingSafeEqual`.

### Supported Webhook Events

| Razorpay Event | Application Behaviour |
|---|---|
| `payment.captured` | Marks the corresponding payment transaction as successful. |
| `order.paid` | Synchronizes the payment and order status. |
| `payment.failed` | Records the failed payment and associated error information. |
| `refund.created` | Records refund information and cumulative refunded amounts. |
| `refund.processed` | Updates the transaction to partially refunded or refunded as appropriate. |

Payment status updates are processed through the `record_payment_transaction_status` database RPC.

### Testing

Razorpay Test Mode supports test credentials and simulated payment flows.

The built-in Sandbox gateway can also be used for testing without processing a real payment.

---

## 15. Supabase Integration

Supabase provides the database, authentication, storage, and backend infrastructure for Orbis.

### Supabase Client Structure

Located in `lib/supabase/`.

| File | Responsibility |
|---|---|
| `client.ts` | Creates the browser Supabase client using `createBrowserClient`. |
| `server.ts` | Creates the server-side client using Next.js cookies. |
| `admin.ts` | Creates the server-only service-role client for trusted backend operations. |
| `env.ts` | Validates required Supabase environment variables. |

### Supabase Features Used

- **Supabase Auth:** Email/password authentication and session management.
- **PostgreSQL:** Relational business data, database functions, triggers, and constraints.
- **Row Level Security:** Business-level data isolation.
- **Supabase Storage:** Creative deliverables and asset uploads.
- **Database RPCs:** Transactional business operations and reporting.

The service-role client is restricted to trusted backend operations, such as webhook processing and scheduled insight generation. Normal user operations use the authenticated Supabase session.

---

## 16. Project Folder Structure

```text
orbis/
├── app/
│   ├── (auth)/                     # Login and signup routes
│   ├── api/
│   │   ├── cron/business-insights/ # Daily automated insight generation
│   │   └── payments/razorpay/webhook/ # Razorpay webhook handler
│   ├── auth/callback/              # Supabase authentication callback
│   ├── dashboard/                  # Protected workspace routes
│   │   ├── appointments/            # Services: appointment scheduling
│   │   ├── bom/                     # Bills of Materials and recipes
│   │   ├── campaign-analytics/      # Agency campaign analytics
│   │   ├── campaign-tasks/          # Agency campaign tasks
│   │   ├── campaigns/               # Marketing campaigns
│   │   ├── command-center/          # AI Command Center
│   │   ├── content-calendar/        # Agency content planner
│   │   ├── customers/               # Shared customer management
│   │   ├── deliverables/            # Creative deliverables and revisions
│   │   ├── ecommerce-analytics/     # E-commerce analytics
│   │   ├── engagements/             # Consulting engagements
│   │   ├── fulfillment/             # E-commerce fulfillment
│   │   ├── insights/                # Business insights and approvals
│   │   ├── inventory/               # Inventory and stock movements
│   │   ├── invoices/                # Consulting invoices
│   │   ├── kitchen/                 # Legacy route redirecting to Orders
│   │   ├── modules/                 # Workspace module configuration
│   │   ├── orders/                  # Shared order management
│   │   ├── payments/                # Payment configuration and transactions
│   │   ├── procurement/              # Suppliers and purchase orders
│   │   ├── production/               # Manufacturing production
│   │   ├── production-costing/       # Production cost tracking
│   │   ├── products/                 # Product and menu catalogs
│   │   ├── quality-control/          # Manufacturing quality inspections
│   │   ├── restaurant-analytics/     # Restaurant analytics
│   │   ├── restaurant-services/     # Restaurant service configuration
│   │   ├── returns/                  # E-commerce returns
│   │   ├── services/                 # Services catalog
│   │   ├── settings/                 # Workspace settings
│   │   ├── storefront/               # Storefront configuration
│   │   ├── tables/                   # Restaurant tables and reservations
│   │   ├── tasks/                    # Consulting tasks
│   │   ├── team/                     # Team management
│   │   ├── workforce-machines/       # Manufacturing workforce and machines
│   │   └── workspaces/new/           # Create additional workspaces
│   ├── invite/                       # Invitation acceptance
│   ├── onboarding/                   # Business creation and onboarding
│   ├── review/                       # External client review portal
│   ├── store/                        # Public e-commerce storefront
│   ├── layout.tsx                    # Root layout
│   └── page.tsx                      # Public landing page
│
├── components/                       # Reusable UI components
│
├── lib/
│   ├── assistant/provider.ts         # Gemini and Groq integration
│   ├── insights/report.ts            # Insight validation and prioritization
│   ├── modules/registry.ts           # Module definitions and availability
│   ├── payments/razorpay.ts          # Razorpay integration helpers
│   ├── supabase/                     # Browser, server, admin clients
│   ├── validations/                  # Zod validation schemas
│   ├── business-workspace.ts         # Workspace resolution
│   ├── inventory-alerts.ts           # Inventory alert calculations
│   ├── onboarding-tour.ts            # Industry-specific onboarding tours
│   └── team-invitations.ts           # Invitation helpers
│
├── supabase/
│   └── migrations/                   # PostgreSQL migrations
│
├── types/                            # TypeScript and Supabase types
├── proxy.ts                          # Next.js request proxy
├── package.json                      # Dependencies and scripts
└── vercel.json                       # Vercel configuration
```

---

## 17. Installation & Local Development

### Prerequisites

- Node.js 20 or later.
- npm.
- A Supabase project.
- Optional: Google Gemini and Groq API keys for AI functionality.
- Optional: Razorpay Test Mode credentials for payment testing.

### Installation

```bash
# 1. Clone the repository
git clone <your-repository-url>

# 2. Navigate into the project
cd orbis

# 3. Install dependencies
npm install

# 4. Configure environment variables
cp .env.example .env.local

# 5. Run TypeScript checks
npm run typecheck

# 6. Start the development server
npm run dev
```

Open:

```text
http://localhost:3000
```

### Production Verification

```bash
# TypeScript validation
npm run typecheck

# Production build
npm run build

# Run production server
npm run start
```

---

## 18. Environment Variables

Environment variables are defined in `.env.example`.

Never commit `.env` or `.env.local` files to version control.

| Variable | Required | Scope | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public / Server | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public / Server | Supabase anonymous/publishable key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Webhooks / Cron | Server-only | Service-role key for trusted backend operations. |
| `CRON_SECRET` | Cron | Server-only | Secret protecting the scheduled insights endpoint. |
| `GEMINI_API_KEY` | Recommended | Server-only | Google Gemini API key. |
| `GROQ_API_KEY` | Optional | Server-only | Groq fallback API key. |
| `RAZORPAY_KEY_ID` | Optional | Server / Checkout | Razorpay Key ID. |
| `RAZORPAY_KEY_SECRET` | Optional | Server-only | Razorpay Key Secret. |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | Server-only | Webhook signing secret configured in Razorpay. |

Example placeholders:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key

SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
CRON_SECRET=your-random-cron-secret

GEMINI_API_KEY=your-gemini-api-key
GROQ_API_KEY=your-groq-api-key

RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your-razorpay-key-secret
RAZORPAY_WEBHOOK_SECRET=your-razorpay-webhook-secret
```

---

## 19. Database Setup & Migrations

All database schema definitions, RLS policies, triggers, and RPCs are maintained in:

```text
supabase/migrations/
```

The current project contains 43 sequential migration files, from:

```text
20261208202000_initial_business_schema.sql
```

through:

```text
20261210220000_services_remove_retail_modules.sql
```

### Applying Migrations

```bash
# Link to the remote Supabase project
npx supabase link --project-ref <your-project-ref>

# Apply pending migrations
npx supabase db push

# Verify migration history
npx supabase migration list --remote
```

> **Important:** If using an existing database that was provisioned manually, verify its migration history before applying migrations. Baseline already-applied migrations using `supabase migration repair` where appropriate instead of resetting the database or deleting existing data.

---

## 20. Deployment on Vercel

Orbis is deployed using Vercel.

### Deployment Steps

1. **Connect the Repository**

   Import the GitHub repository into Vercel and select the repository root as the project root.

2. **Configure Environment Variables**

   Add the required environment variables from Section 18 under Vercel Project Settings → Environment Variables.

3. **Configure Razorpay Webhooks**

   In the Razorpay Dashboard, configure the webhook endpoint:

   ```text
   https://<your-domain>/api/payments/razorpay/webhook
   ```

   Set the webhook secret to match `RAZORPAY_WEBHOOK_SECRET`.

   Subscribe to:

   - `payment.captured`
   - `order.paid`
   - `payment.failed`
   - `refund.created`
   - `refund.processed`

4. **Configure Daily Insights Cron**

   Schedule an authenticated POST request to:

   ```text
   https://<your-domain>/api/cron/business-insights
   ```

   Include the header:

   ```text
   Authorization: Bearer <CRON_SECRET>
   ```

5. **Deploy**

   Push changes to the production branch. Vercel builds and deploys the Next.js application.

---

## 21. Security Considerations & Error Handling

Orbis applies security controls at the application, authentication, and database layers.

### Row Level Security

RLS is enabled across business-scoped tables. Database operations using the authenticated user's Supabase JWT are restricted according to workspace membership and policy rules.

### Server-Only Secrets

The following credentials must never be exposed to client-side code:

- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `GROQ_API_KEY`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `CRON_SECRET`

Sensitive server-side modules use server-only protections.

### Constant-Time Secret Comparison

`crypto.timingSafeEqual` is used for secret and signature comparisons in the cron and Razorpay webhook verification flows.

### Schema Validation

Zod validates Server Action inputs, domain data, and AI provider responses before processing or persistence.

### AI Guardrails

- Business context is filtered according to enabled workspace modules.
- AI prompts treat external inputs and context as untrusted data.
- The AI layer is instructed not to invent business metrics.
- Provider failures are handled through fallback logic.

### Error Handling

Errors are sanitized before being returned to the user. Internal stack traces, credentials, and sensitive server information are not exposed in application responses.

---

## 22. Screenshots

Application screenshots are stored in `docs/screenshots/`.

| Area | Screenshot |
|---|---|
| Landing Page | `docs/screenshots/landing-page.png` |
| Onboarding | `docs/screenshots/onboarding.png` |
| Interactive Workspace Tour | `docs/screenshots/workspace-tour.png` |
| Multi-Workspace Switcher | `docs/screenshots/workspaces.png` |
| Team Management | `docs/screenshots/team-management.png` |
| Team Invitation | `docs/screenshots/team-invitation.png` |
| Retail Dashboard | `docs/screenshots/retail-dashboard.png` |
| Restaurant Dashboard | `docs/screenshots/restaurant-dashboard.png` |
| Services Dashboard | `docs/screenshots/services-dashboard.png` |
| Consulting Dashboard | `docs/screenshots/consulting-dashboard.png` |
| Marketing Agency Dashboard | `docs/screenshots/marketing-agency-dashboard.png` |
| Manufacturing Dashboard | `docs/screenshots/manufacturing-dashboard.png` |
| E-commerce Dashboard | `docs/screenshots/ecommerce-dashboard.png` |
| AI Command Center | `docs/screenshots/ai-command-center.png` |
| Insights & Actions | `docs/screenshots/insights.png` |

---

## 23. Future Improvements & Known Limitations

The following items are identified as future improvements or known limitations in the current implementation.

### Automated Testing

The project currently includes TypeScript checks and production build validation. A comprehensive automated unit, integration, and Playwright UI test suite is not yet included.

### Insights Module Availability

The current `isModuleAvailable` implementation in `lib/modules/registry.ts` gates the Insights sidebar entry on Retail, Services, Consulting, and Agency module combinations.

However, the insight SQL and TypeScript schema also support Manufacturing, Restaurant, and E-commerce insight types.

The module availability rules should be aligned so these industries can access their supported Insights functionality.

### Campaign Analytics Integrations

Campaign analytics currently supports manual channel metric entry, including:

- Impressions
- Reach
- Clicks
- Conversions
- Spend
- ROAS

Automated synchronization with external advertising platforms such as Meta Ads and Google Ads is a future enhancement.

### Multi-Currency Support

The current default currency is INR (₹). Per-workspace currency configuration and multi-currency reporting are future improvements.

### Email Delivery Configuration

Production deployments should configure a custom SMTP provider through Supabase Auth to improve the reliability of invitation and authentication email delivery.

---

## 24. Conclusion

Orbis demonstrates how a single multi-tenant Next.js and Supabase architecture can support different business industries without sacrificing data isolation, code reuse, or operational depth.

By combining industry-adaptive workspaces, transactional PostgreSQL workflows, role-based access control, payment synchronization, and a grounded dual-provider AI layer, Orbis provides a unified foundation for modern business management.

Rather than building separate applications for different industries, Orbis brings them together through a shared platform that adapts to the way each business operates.

**Orbis — One platform. Different industries. Smarter business operations.**
