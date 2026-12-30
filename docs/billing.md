# Buddies Plus

Web and iOS use the same Buddies user, PostgreSQL database, capability policy and server routes. The release profile controls which features ship. A subscription never overrides a release restriction. Enforce canUse on premium writes after normal authorization. Existing records remain readable. The Plus page gates premium writes. The native host provides checkout and restore.

## Deployment

Apply the BillingAccount migration once per database and generate Prisma before use. Keep the following variables server-side in both builds.

- APPLE_BILLING_ENV set to Production or Sandbox. Use Sandbox only in isolated testing deployments with a separate database. Never fall back from Production to Sandbox.
- APPLE_ISSUER_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY from an App Store Connect In-App Purchase key.
- APPLE_BUNDLE_ID, APPLE_PLUS_MONTHLY and APPLE_PLUS_ANNUAL matching one auto-renewable subscription group. StoreKit displays localized prices.

Without configuration the API offers free capabilities and rejects purchase preparation. Each linked account status read queries Apple live. No renewal scheduler or webhook is required for this pull model. The server trusts only Apple's authenticated HTTPS status response. It decodes the embedded fields without independent JWS signature verification. Never reuse this decoder for notifications or device-supplied payloads.

## StoreKit contract

1. Authenticate with the existing Buddies session. GET /api/billing returns plan, capabilities and subscription status. Treat 503 as unknown and retry. Free safety actions never need this request.
2. POST JSON {"action":"prepare"} to /api/billing. Use the returned product IDs with StoreKit and pass the UUID to purchase as appAccountToken.
3. For a verified purchase or transaction update, POST {"action":"restore","originalTransactionId":"123"} using the original ID as a decimal string. Finish after successful acknowledgement. Never submit account IDs, prices or asserted access levels.
4. For user-initiated Restore Purchases, run AppStore.sync(), then process verified current entitlements using the same restore endpoint. Restore requires the original Buddies account. Unlinked legacy purchases and family sharing require separate handling.
5. Refresh after subscription management and foregrounding. Cancellation preserves access until expiry. Refunds and revocations apply on the next lookup.

## Final release checks

Run the full repository checks in both profiles, migration and database tests, and browser journeys. Exercise Apple sandbox purchase, cross-account rejection, renewal, cancellation, expiry, refund, grace, unavailable service, restore after reinstall and account merge. Verify physical device and TestFlight flows before enabling checkout.
