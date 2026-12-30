# Buddies iOS release profile

Build a separate Next.js deployment with `NEXT_PUBLIC_BUDDIES_RELEASE=ios-v1` set before building. Leave the variable unset for the full web deployment. Rebuild after changing it. Screen width does not determine API access.

Use the iOS deployment for app links and authentication callbacks. Verify Clerk returns to this deployment. Keep Meta callbacks and MCP clients on the web deployment.

## Smoke tests

- Check the four primary tabs at phone and tablet widths.
- Visit /map and /find-dog. Both should open the missing dog list. Check scanning, sighting submission, map loading and marking a dog safe.
- Verify /api/mcp and /api/social/packs return 404. Confirm privacy and moderation controls work.
- With one direct and one pack thread, verify that only the direct thread opens. Check that marking all alerts read leaves the pack alert unread on web.
- Verify notifications refresh by polling. The mobile profile omits mixed user notification channels and nearby subscriptions. Direct conversation channels remain enabled.

This profile controls feature availability. It does not replace authentication, store entitlements or membership checks.
