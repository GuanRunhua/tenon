# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary:** administrators and operations staff of the one organization a deployment serves. They work in a desktop browser and manage users, roles, permissions and, later, business data as routine work.
- **Super administrators** are a subset of them. In the first phase only they edit role permissions and assign roles.
- **Secondary:** development teams that copy Tenon to start a business admin and add their own modules to it.

## Product Purpose

Tenon is a reusable admin foundation: the capabilities every business admin needs before any domain feature. The first phase covers sign-in and the signed-in account, users, roles and permissions, and the operation log. Success means an organization can deploy it and control who may do what, with every management change traceable, and a team can build business modules on it without reworking the base.

## Positioning

- **Contract first, typed end to end:** API and Admin share one oRPC contract package, and every change starts there.
- **One API, two runtimes:** the same API runs on Node behind a VPS and on Cloudflare Workers.
- **Copy and own:** a business copies the foundation and maintains its copy independently, with no promise to follow upstream versions.
- **The server decides, and records:** every procedure declares its access level, the API makes the final authorization decision, UI visibility grants nothing, and management operations go to the operation log.

## Operating Context

- Single tenant: each deployment serves one organization. Isolating data between organizations is outside the first phase.
- Admin is a single-page app that calls the API same-origin under `/api`. Deployment targets are a VPS and Cloudflare ([deploy/README.md](deploy/README.md)).
- An administrator creates each account with an initial password. The new user must complete first-password setup before using normal functions, either from an email link or with account name and initial password. The second path does not depend on email.

## Capabilities and Constraints

- **Exists:** the application shell, which loads the current session, and `account.me`.
- **Planned:** sign-in, first-password setup and password recovery; account-state checks; the permission catalog and roles; user management (create, disable, soft delete, restore); the operation log.
- A user can hold several roles, and their permissions are the union. Roles combine predefined permissions only.
- The interface is bilingual, Chinese and English. The i18n approach is undecided, and final user-facing copy waits for it.
- Hard deletion, multi-tenancy, and content management (articles, pages, publishing) are not part of this product.
- [CONTEXT.md](CONTEXT.md) defines the domain terms, including disable versus soft delete versus restore. "CMS" in conversation means Admin.

## Brand Commitments

- The interface carries the Tenon name and mark. A tenon is the projecting half of a mortise-and-tenon joint.
- No mark, logo or voice guide exists yet.

## Evidence on Hand

- No logo, imagery, screenshots, customer names, testimonials or production deployments exist. Future work must not invent them.
- Product sources: [CONTEXT.md](CONTEXT.md) for terms and [docs/architecture.md](docs/architecture.md) for modules and their status.

## Product Principles

1. **The server is the authority.** The interface reflects what the API allows and never stands in for an access check.
2. **Every management change is traceable:** who did what to which object, when, and with what result. Passwords and tokens are never part of the record.
3. **Account state is explicit.** Pending first password, disabled, soft-deleted and restored each have defined consequences that the interface makes visible.
4. **A foundation, not a finished business app.** Base capabilities stay domain-neutral so business modules can plug in under one module name across contracts, API and Admin.

## Accessibility & Inclusion

- Follow [frontend standard: accessibility](docs/coding-standards/frontend.md#accessibility). No WCAG conformance level has been set.
- Chinese and English users are both first-class.
