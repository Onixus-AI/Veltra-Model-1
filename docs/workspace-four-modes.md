# Four workspace modes

Personal, Dev, Creator, and Business share the black workspace shell, cyan controls, command navigation, and optional Chat pane. Service businesses use Business tools rather than a fifth mode.

| Mode | Existing entry points | Purpose |
| --- | --- | --- |
| Personal | Chat, Mail, project files, selected personal connectors | Organize the day and personal projects |
| Dev | Super Coder, GitHub, Vercel, Supabase, Railway, n8n | Build, review, preview, and release software using granted capabilities |
| Creator | Chat, image creation, project files, Mail, creative connector catalog | Develop briefs, create images, and prepare campaigns |
| Business | CRM, Mail, Business OS, commerce and service tools | Operate customer workflows and review outreach |

Creator's catalog includes creative, marketing, community, and knowledge tools. A catalog entry does not imply an available integration. Existing planned statuses and connection checks remain authoritative. This increment does not implement video production, scheduling, or automatic publishing.

The mode parser accepts saved `personal`, `dev`, and `business` values and migrates legacy `work` to `business`. `creator` works in saved preferences and `?mode=creator` links. Opening Mail preserves the selected mode; opening development or customer-operation tools selects their relevant mode.

Unsent text, image-mode choice, project files, and the current artifact are held separately for each mode during this mounted workspace session. Mode changes reset active tool and cloud selection as before. These drafts are not durable project storage, new permission boundaries, or separately scoped cloud histories. Cloud conversation access remains enforced by the existing account/workspace rules.

Verification includes four-mode parsing, connector filtering, per-mode starter prompts, browser mode switching and draft restoration, relevant sidebar actions, and mobile layout. Personalization and backgrounds are deferred to the roadmap.

## Canonical Workspace consolidation

Veltra-Model-1 owns the user-facing Workspace shell, mode switcher, business selection and navigation. Radiant remains the Onixus public/admin application and the authenticated service backend for Signal and existing client service records. This is a UI consolidation, not a database or authentication migration.

Workspace Overview links to Client services & roadmap. `/workspace/signal?open=client-services` and the Signal canvas's fixed tool selector open existing client services, roadmap, brand, website, publishing, design and review tools through the existing authenticated embed. Only fixed tool identifiers and narrowly allowed service-view parameters cross the navigation boundary. Business membership, parent origin/window/nonce checks and one-use identity verification remain mandatory. No bearer token is added to a tool URL. Existing saved work and policies remain in their source project.

Radiant's top-level `/workspace` and `/workspace/veltra` become compatibility redirects. Its client login and `/workspace/continue` remain identity endpoints for the existing Onixus handoff; do not redirect those endpoints or this creates a login loop. The old dashboard is available only inside the authenticated client-services view. Its duplicate sidebar/launch button are removed there. Admin/tenant-admin routes remain separate.

Release both applications together after preview verification: legacy entry → Veltra sign-in → correct business → client services; verify every tool selection, draft preservation, roadmap query, sign-out, and cross-business denial. Automated route tests are not evidence of a live authenticated release. Do not delete source tables, migrate identities, or enable an unverified bridge flag as part of this cleanup.
