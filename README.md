# Buddies SPA V2

Buddies is a mobile-first dog identity, safety, walking, and social web application. Dog and owner profiles, QR identity, lost-dog reporting, dog discovery, maps, walks, messaging, and community activity are organized in one signed-in product.

## Product design

The application uses a Next.js App Router frontend with server-side routes and PostgreSQL-backed domain data. Prisma models and migrations define durable data; authentication, validation, and ownership checks are enforced by server routes. Map views support walk planning and nearby social activity. Public dog and QR pages are designed to expose a dog's shareable safety information.

## Implemented application capabilities

The following capabilities have application code in the repository. “Implemented” describes checked-in code; it does not by itself mean the capability is configured, complete as a user workflow, or verified in production.

- **Dog identity and safety:** owner and dog profiles, QR pages and scanning, and lost-dog reporting and discovery.
- **Photo recognition:** enrollment and search flows integrate with the dog-reidentification service. Image normalization and similarity feedback are implemented in the application; successful recognition depends on the external service and its configuration.
- **Social and walks:** buddy requests, walk invitations, maps and route planning, packs, pack discovery, meetups, and social navigation. Issue #54 records acceptance gaps in map navigation and the map's live interaction flow; see the stabilization status below.
- **Messaging:** message routes and persisted conversation history exist. Issue #54 reports that the production messages page is walk-thread-centric and lacks a usable general compose/recipient-selection workflow. Do not describe general direct messaging as production-ready until the acceptance criteria are verified.
- **Accounts:** Clerk sign-in and sign-up UI exist. Email verification and first-login provisioning depend on Clerk configuration and require the acceptance checks described in issue #54.
- **Public information:** privacy, terms, and data-deletion pages, plus a data-deletion request status view.
- **MCP:** `/api/mcp` provides read-only, owner-scoped tools for dog profiles, walks, and unread notifications. Personal access tokens can be created in account settings and revoked.
- **Media and temporary activity:** application support for Cloudflare R2 media storage and Upstash Redis. Nearby check-ins require the production Redis setup unless the application architecture is changed.

## Configuration required

These capabilities require the listed services or settings before they can operate in a deployment:

| Capability | Requirement |
| --- | --- |
| Accounts and protected features | Clerk production credentials and configured sign-in options |
| Persistent application data | PostgreSQL connection and applied Prisma migrations |
| Maps and routes | Mapbox public token |
| Realtime messages and presence | Ably keys, plus verified channel authorization, subscriptions, and event reconciliation |
| Temporary activity and check-ins | Upstash Redis credentials in the configured production environment |
| Media uploads | Cloudflare R2 credentials, bucket, and public URL |
| Dog photo enrollment and search | Recognition service endpoint and token, calibrated match threshold, and enrollment setting enabled |
| Meta connections, sharing, and messaging | Meta app and webhook configuration, required permissions and review, plus application feature flags enabled |

Missing configuration can leave the related feature unavailable even though its application code is present. The example environment file documents variable names; production values belong in the hosting provider's environment settings.

## Open stabilization gate

[Issue #54](https://github.com/Alendor22/Buddies_SPA/issues/54) is open and defines a production rollout gate requiring two-user acceptance testing on dogbuddies.net. Its observations are dated September 4, 2026, so they should be treated as reported gaps pending a fresh verification, not as proof that every symptom still reproduces.

The issue calls for acceptance of:

- General dog-to-dog messaging, with recipient selection and an explicit sender dog profile.
- First-time and returning sign-in without a manual refresh, plus verified email sign-up.
- Reliable bidirectional map reports and presence, including recovery after reconnect.
- A clear active-dog selector and ownership validation for map activity.
- Complete mobile navigation without overlapping controls.
- Verified production check-ins configuration or removal of an obsolete Redis dependency.

Until the issue's two-user acceptance criteria pass and the issue is updated, these workflows should not be presented as production-ready. Refer to the issue for the detailed test cases and release criteria.

## Planned work and status

A feature is **planned** only when it is tracked as future work and is not represented by working application code. Check the repository's current issues and project tracking for the active roadmap. Historical product requests, disabled integrations, and unverified behavior are not evidence that a feature is available.

Before describing a capability as production-ready, verify its current implementation, required configuration, and behavior in the target deployment. Describe each integration-dependent or gated feature with its specific prerequisite.

## Technology

- Next.js 16 App Router, React 19, TypeScript, Node.js 24+
- Tailwind CSS 4, Zustand 5, Zod 4
- PostgreSQL, Prisma 7 with the PostgreSQL adapter
- Clerk authentication
- Mapbox GL / `react-map-gl`
- Ably realtime transport (requires configuration)
- Upstash Redis
- Cloudflare R2 through the AWS S3-compatible SDK
- Dog recognition service on Fly.io
- Vercel hosting; GitHub Actions for CI, gated production deployment, smoke checks, and service deployment

## Build, release, and production status

The GitHub Actions CI workflow runs phase-contract and Prisma checks, typecheck, lint, progressive tests with coverage, a CI-safe Next.js build, PostgreSQL migration and invariant tests, and Chromium browser journeys. `npm run build:ci` avoids production database migrations. `npm run build` runs `prisma migrate deploy` before the app build.

The production workflow is configured to deploy only after successful CI; production smoke checks then validate the exact deployed commit. The Fly.io workflow deploys the recognition service when its service files change or when manually dispatched.

**Evidence snapshot (November 27, 2026):** Vercel reported the production deployment for `main` at commit `a0e0d8194e671d106c0c94f41a59f14e958139e7` as Ready. A deep readiness request to <https://www.dogbuddies.net/api/health?deep=1> returned `ready: true`, with database and Redis healthy, auth and Mapbox configured, and R2 configured. Ably reported `not_configured`. The latest GitHub CI run for that commit had validation and database-test jobs successful, while the critical Chromium browser-journey job failed; automated production deploy and smoke workflows were skipped. This snapshot records the reported results at that time; it does not establish current status or turn the failed browser gate into a passing result.

Production status can change. Before release or operational decisions, check the [latest CI runs](https://github.com/Alendor22/Buddies_SPA/actions), the Vercel deployment's source SHA, and the deep readiness endpoint. A liveness response alone does not verify database or service readiness.

## Validation commands

```bash
npm run audit:phases
npm run typecheck
npm run lint
npm test
npm run build:ci
```

Additional suites: `npm run test:database` needs a disposable PostgreSQL database; `npm run test:e2e` needs the Playwright Chromium setup and configured test authentication. `npm run test:all` runs the full suite. `npm run check` combines phase audit, Prisma generation, typecheck, lint, fast tests, and the CI build.

For production variables, migration sequencing, readiness checks, release gates, and rollback instructions, see [DEPLOYMENT.md](./DEPLOYMENT.md).
