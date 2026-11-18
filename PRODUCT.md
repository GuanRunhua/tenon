# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary:** administrators and operations staff of the one organization a deployment serves. They mostly work in a desktop browser, the interface must also work well on mobile, and they manage users, roles, permissions and, later, business data as routine work.
- **Super administrators** are a subset of them. In the first phase only they edit role permissions, assign roles and reset other users' sign-in methods.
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

- **Exists:** the sign-in, first-password setup and password recovery pages; the signed-in app layout, which loads the current session and offers a sidebar menu built from the pages, a breadcrumb, page tabs, the language selector, an account menu with My account and sign-out, and a common page header; and `account.me`, including current permissions. The API provides account-state checks, seeding of the first super administrator, and user list/create/rename/disable/enable/soft-delete/restore/initial-password-reset and administrative session-sign-out operations. The Users page exposes these operations through permission-filtered navigation, row menus and dialogs, including local initial-password handoff and welcome/password reset email choices. Eight permission keys cover user operations other than sign-in-method reset, role reading, operation-log reading and email delivery-log reading. The Roles API and Admin page provide create/edit/delete/restore and member management; Users displays roles and provides assignment, resend welcome email and locally resumable create → assign → welcome email; ordinary accounts receive the union of their live roles on each request, and only super administrators change roles or assignments. Management writes record successes and authorized business rejections in the database; administrator emails use Tenon-issued 72-hour welcome and 24-hour password reset links and report delivery outcomes. The operation log lists those records newest first for holders of its read permission, with date, action, target type, outcome and actor filters and actor name/email search, shows current names (marking deleted users and roles), opens each record's changes and request details in a read-only panel, and is reachable from Users and Roles rows for one object's history. Records cannot be edited, deleted or exported.
- My account at `/account` provides Profile, password change and signed-in devices through the header, without a sidebar entry. Profile edits the name and shows read-only email/last sign-in; confirmed names feed the header, Home and watermark. Dirty Profile navigation and active-tab refresh require a discard decision. Password change keeps this device signed in and signs out others; own devices support confirmed one/other-device sign-out. Users includes sortable/filterable nullable Last sign-in (Never) and permission-gated Sign out all devices for eligible other accounts, without changing their status, roles or password. Own profile rename and administrative session sign-out remain recorded; own first-password setup and device revocations commit with their security events. Recent activity shows only the signed-in account's security history, with internal scrolling, Refresh and Load more. The operation log also records successful and known-account failed sign-ins and complete native password change/recovery outcomes; rejected sign-in has an anonymous actor and never stores the attempted email. Browser acceptance remains a separate delivery gate.
- The email delivery log under Logs lists every email Tenon sent, newest first, for holders of its read permission: recipient, the user's current name, template, language and status, with recipient search and status, template and time filters. Records never hold the message body. With a Resend webhook secret configured, delivery events such as delivered, bounced and marked as spam set the shown status and appear in each record's panel; without one the log shows whether Resend accepted each email.
- Two-factor authentication is optional for every account: authenticator TOTP, provider-dependent emailed codes (email-only enrolment is supported), and ten single-use backup codes. My account hosts password-confirmed enable/disable/regeneration; password sign-in completes its same-page code step before access or successful sign-in history. Users includes a filterable 2FA column and Reset sign-in methods clears password/2FA and signs out every device under the existing protected-target rules. No trusted devices or phone channels are offered.
- Passkeys are an optional full sign-in method beside the password, never a second factor: every account keeps its password. My account lists them by name and creation time with rename and delete; adding one confirms the current password, then the browser prompt, then an editable name defaulting to the browser and OS. Sign-in offers "Sign in with passkey" and passkey autofill on the email field and skips two-factor authentication. Browsers without WebAuthn see no passkey entry on sign-in, and My account keeps existing passkeys manageable with a note in place of Add passkey. Reset sign-in methods also deletes the user's passkeys. Passkeys are bound to the public domain; changing it requires users to add them again.
- Production email delivery uses Resend with localized recovery, welcome, password reset and second-factor messages. Without a configured provider these email capabilities are unavailable.
- A user can hold several roles, and their permissions are the union. Roles combine predefined permissions only.
- Each role also has a unique, human-readable role key separate from its localized display names. Administrators enter it manually at creation using lowercase English letters, digits and hyphens; it cannot be changed after saving.
- The interface supports Simplified Chinese and English, with English as the default. The application layout uses i18next with react-i18next and includes a language selector; new user-facing copy uses the same catalogs.
- Signed-in users' language choices are saved to their accounts and reused when they sign in on another device.
- Personal preferences are managed separately from authentication details. Language and appearance are saved to the account. The appearance foundation includes theme mode, five original colour roles, four finite paired theme profiles, independent root size/radius, compatible layout defaults and sparse personal Form preferences. Existing theme/settings controls continue to provide mode, preset/custom primary, tabs/style/width, canvas/panel, breadcrumbs and page-entry animation. Changes preview immediately and save automatically; continuous colour/width input saves on commit or a500ms pause. Complete theme application and reset use one existing save; reset clears personal Form overrides while preserving language, project/per-form declarations, the current page/tabs and local Table settings. Shared Form presentation is adopted by authentication, ordinary dialogs, filters and existing settings. Six navigation modes share the filtered menu, measured frame regions, content/layout scrolling, tabs and project Footer; temporary responsive changes retain account intent. Appearance/Layout/Form/General/Presets expose the complete approved controls; permitted-page search and the optional literal signed-in watermark use the same foundation. Native visual, accessibility and gesture acceptance remains separate from source and regression evidence.
- Page tabs keep visited pages in order, with Home fixed first. Each page retains its last query/hash URL, Query cache and URL-specific scroll position; page components remount when switching, so local form state is not kept alive. Tabs support closing, refresh, pointer reordering and keyboard menu moves. Profile protects unsaved edits through page/section/tab/history/unload confirmation and a refresh decision before invalidation or remount; cancellation preserves its draft and the existing tab generation. Unknown addresses show the app's 404 with the existing tabs unselected; clicking a tab leaves the 404. Browser-page-session restoration defaults on and remembers addresses/order for the current account; disabling it affects the next session initialization without closing mounted tabs. Restoration drops addresses that no longer match an eligible page, and sign-out and session recovery clear them. Phones and the account's tabs preference can hide the bar while visited-page tracking continues.
- Guests use the language last used in the current browser, or English on a first visit. Signing in applies the account language, with English as a new account's default. Signing out preserves the language used before sign-out and remembers it in the browser.
- Appearance starts from validated browser mode/original-primary memory, or system theme and the default blue. A fully authenticated account applies its saved appearance; other devices receive changes on their next account load. Guests, preload and pending first-password accounts use Original/default new settings and no personal Form overrides. Sign-out preserves only permitted mode/original primary browser memory and clears the former account's profile, typography/radius, semantic overrides, grayscale and Form effects. The canonical first-paint colours are recomputed under Original policy; account profile/settings are never cached in the browser.
- Custom role names also support Simplified Chinese and English translations. Administrators maintain both in one role form; one save makes the changes effective without a separate translation review or publishing step. English is required, Simplified Chinese is optional, and a missing Chinese translation falls back to the role's English name.
- Explicitly entered role names must be unique within the same language, including soft-deleted roles, ignoring surrounding spaces and English letter case. A missing translation reserves no name in that language; display fallback may produce the same visible name for different roles, identified by their immutable keys.
- System copy is maintained by developers and released with the application; administrators do not edit it online.
- Both system-copy catalogs must be complete to pass quality checks. Unexpected missing Chinese copy falls back to English at runtime; optional Chinese role names retain their separate fallback rule.
- Hard deletion, multi-tenancy, and content management (articles, pages, publishing) are not part of this product.
- [CONTEXT.md](CONTEXT.md) defines the domain terms, including disable versus soft delete versus restore. "CMS" in conversation means Admin.

## Brand Commitments

- The interface carries the Tenon name and mark. A tenon is the projecting half of a mortise-and-tenon joint.
- Visual standard: a conventional, polished enterprise interface with Tenon Original as the incumbent blue default. Three optional finite systems—Native Desk(purple), Baseline(black/white) and Enterprise Grid(green)—vary English typography, neutral/material layers, component grouping, boundaries/elevation and per-role radius over the same stateful components. Chinese keeps system fallback. Primary/info/success/warning/error originals remain independently configurable; recommendation and info-follow-primary default on, while readability protection remains active when recommendation is off. Six primary-colour shortcuts remain separate from four complete themes. Choose a complete theme through the top-right Interface settings → Presets → Preset theme; the entry shows the current/customized choice and can reapply it. Theme application preserves saved root size, independent layout/Form/general choices and live business state; no arbitrary CSS, remote theme loader, component-stack replacement or new Chinese font delivery.
- The approved Tenon identity is an original five-part geometric SVG mark with pixel-aligned small geometry and outlined lettering. Guest sign-in uses an inset brand panel, neutral frame and open form; its decorative one-shot assembly respects reduced motion. No voice guide exists yet.

## Evidence on Hand

- The approved SVG identity and login design are implemented in Admin. No customer imagery, customer names, testimonials or production deployments exist. Future work must not invent them.
- Product sources: [CONTEXT.md](CONTEXT.md) for terms and [docs/architecture.md](docs/architecture.md) for modules and their status.

## Product Principles

1. **The server is the authority.** The interface reflects what the API allows and never stands in for an access check.
2. **Every management change is traceable:** who did what to which object, when, and with what result. Passwords and tokens are never part of the record.
3. **Account state is explicit.** Pending first password, disabled, soft-deleted and restored each have defined consequences that the interface makes visible.
4. **A foundation, not a finished business app.** Base capabilities stay domain-neutral so business modules can plug in under one module name across contracts, API and Admin.

## Accessibility & Inclusion

- Follow [frontend standard: accessibility](docs/coding-standards/frontend.md#accessibility). No WCAG conformance level has been set.
- Every function is keyboard-operable with visible focus and accessible names, keeps the semantics its component primitives provide, sufficient contrast, 44px coarse-pointer targets and reduced motion. Screen-reader-only additions are built when a requirement asks for them, since no current use case depends on a screen reader.
- Chinese and English users are both first-class.
