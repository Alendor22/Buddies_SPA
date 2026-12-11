# Buddies SPA V2

Buddies is a mobile-first dog identity, safety, walking, and social web application. Dog and owner profiles, QR identity, lost-dog reporting, dog discovery, maps, walks, messaging, and community activity are organized in one signed-in product.

## Product design

The application uses a Next.js App Router frontend with server-side routes and PostgreSQL-backed domain data. Prisma models and migrations define durable data; authentication, validation, and ownership checks are enforced by server routes. Map views support walk planning and nearby social activity. Public dog and QR pages are designed to expose a dog's shareable safety information.

## Implemented application capabilities

The following capabilities have application code in the repository. “Implemented” describes checked-in code; it does not by itself mean the capability is configured, enabled, or verified in production.

- **Dog identity and safety:** owner and dog profiles, QR pages and scanning, and lost-dog reporting and discovery.
- **Photo recognition:** enrollment and search flows integrate with the dog-reidentification service. Image normalization and similarity feedback are implemented in the application; successful recognition depends on the external service and its configuration.
- **Social and walks:** buddy requests, walk invitations, maps and route planning, packs, pack discovery, meetups, and social navigation.
- **Dog check-ins:** signed-in owners can publish expiring dog-first locations and find active nearby dogs. Check-ins honor privacy settings and include nearby-location filtering; PostgreSQL is authoritative, with Redis used as an optional cache.
- **Messaging:** conversation history and message routes are persisted in application data, with Redis-backed short-lived caching. Realtime delivery is provided through Ably when configured.
- **Account and public information:** privacy, terms, and data-deletion pages, plus a data-deletion request status view.
- **MCP:** `/api/mcp` provides read-only, owner-scoped tools for dog profiles, walks, and unread notifications. Personal access tokens can be created in account settings and revoked.
- **Media and temporary activity:** application support for Cloudflare R2 media storage and Upstash Redis.

## Configuration required

These capabilities require the listed services or settings before they can operate in a deployment:

| Capability | Requirement |
| --- | --- |
| Accounts and protected features | Clerk production credentials and configured sign-in options |
| Persistent application data | PostgreSQL connection and applied Prisma migrations |
| Maps and routes | Mapbox public token |
| Realtime messages and presence | Ably server API key; the application issues realtime tokens through its server route |
| Temporary activity and rate limiting | Upstash Redis credentials; PostgreSQL remains authoritative for check-ins and messages |
| Media uploads | Cloudflare R2 credentials, bucket, and public URL |
| Dog photo enrollment and search | Recognition service endpoint and token, calibrated match threshold, and enrollment setting enabled |
| Meta connections, sharing, and messaging | Meta app and webhook configuration, required permissions and review, plus application feature flags enabled |

Missing configuration can leave the related feature unavailable even though its application code is present. The example environment file documents variable names; production values belong in the hosting provider's environment settings.

## Planned work and status

A feature is **planned** only when it is tracked as future work and is not represented by working application code. Check the repository's current issues and project tracking for the active roadmap. This README does not treat historical product requests, disabled integrations, or unverified production behavior as available features.

Before describing a capability as production-ready, verify its current implementation, required configuration, and behavior in the target deployment. Integration-dependent and gated functionality should be described with its specific prerequisite rather than grouped with unconditional features.

## Technology

- Next.js 16 App Router, React 19, TypeScript, Node.js 24+
- Tailwind CSS 4, Zustand 5, Zod 4
- PostgreSQL, Prisma 7 with the PostgreSQL adapter
- Clerk authentication
- Mapbox GL / `react-map-gl`
- Ably realtime transport (requires configuration)
- Upstash Redis (short-lived caches and temporary activity)
- Cloudflare R2 through the AWS S3-compatible SDK
- Dog recognition service on Fly.io
- Vercel hosting; GitHub Actions for CI, gated production deployment, smoke checks, and service deployment

## Build, release, and production status

The GitHub Actions CI workflow runs phase-contract and Prisma checks, typecheck, lint, progressive tests with coverage, a CI-safe Next.js build, PostgreSQL migration/invariant tests, and Chromium browser journeys. `npm run build:ci` intentionally avoids production database migrations. `npm run build` runs `prisma migrate deploy` before the app build.

The production workflow is configured to deploy only after successful CI; production smoke checks then validate the exact deployed commit. The Fly.io workflow deploys the recognition service when its service files change or when manually dispatched.

**Evidence snapshot (December 11, 2026):** Vercel reports the production deployment for `main` at commit `ce98088876efa330625cee2b9bdcf3d713313551` as Ready. A deep readiness request to `https://www.dogbuddies.net/api/health?deep=1` at 14:52 UTC returned `ready: true`; database and Redis were healthy, auth, Mapbox, Ably, and R2 were configured. The latest GitHub CI run for that commit completed successfully on November 29, and the production smoke workflow for the same commit also succeeded. The gated Deploy Production workflow for that commit did fail during its Vercel build: Vercel pulled redacted placeholders for Upstash values into the build environment, and Redis client initialization rejected the placeholder URL while collecting data for the account-token API routes. The Deploy step was skipped. The live deployment and fresh readiness response confirm the currently served commit is healthy at the time checked; they do not resolve that CI deployment-workflow build failure.

Production status can change after this snapshot. Before release or operational decisions, check the [latest CI runs](https://github.com/Alendor22/Buddies_SPA/actions), the Vercel deployment's source SHA, and the deep readiness endpoint. A liveness response alone does not verify database or service readiness.

## Local development

Requirements: Node.js 24 or later, npm, and PostgreSQL. Copy the example environment file, set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to your local database, and add the Clerk credentials required for signed-in flows. Keep real secrets out of source control.

```bash
npm ci
cp .env.example .env
npx prisma generate
npm run prisma:deploy
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For a development schema change, use `npm run prisma:migrate` to create and apply a migration. Mapbox, Ably, Redis, R2, and dog-recognition variables are described in [`.env.example`](./.env.example); optional integrations need valid values before their features work. See [DEPLOYMENT.md](./DEPLOYMENT.md) for deployment variables, migration sequencing, readiness checks, release gates, and rollback instructions.

## Validation commands

```bash
npm run audit:phases
npm run typecheck
npm run lint
npm test
npm run build:ci
```

Additional suites: `npm run test:database` needs a disposable PostgreSQL database; `npm run test:e2e` needs the Playwright Chromium setup and configured test authentication. `npm run test:all` runs the full suite. `npm run check` combines phase audit, Prisma generation, typecheck, lint, fast tests, and the CI build.
