# Social sign-in verification

Buddies uses Clerk for Google and Facebook authentication. One Clerk identity maps to one Buddies user and its dogs, messages and other records.

## Connecting a login

A first social sign-in asks whether to create a new profile or sign in to an existing one. To connect an existing profile, sign in with the original method and open Account → Google and Facebook logins. Select the provider to connect and complete its OAuth flow. Buddies then asks for an email code and an explicit confirmation. The profile remains locked until the connection is confirmed.

Clerk can automatically associate providers with the same verified email during sign-in. When a newly associated provider reaches Buddies, the same review applies. If the user declines, they can remove the unconfirmed login when another sign-in method remains, or manage connections in Clerk's account panel before signing out.

For different email addresses, sign in to the original Buddies profile and connect the other provider from Account. If both providers already belong to separate Buddies profiles, use the verified merge described below. Email matches alone never authorize a merge.

## Deployment

The additive `20261220170000_social_login_verification` migration stores approved provider account IDs. Existing social users without recorded approvals will complete the review once. Enable Google and Facebook, required verified email, and email-code verification in the appropriate Clerk instance. The app's Meta business connection remains separate from Facebook sign-in.

Test both provider orders, cancellation, an existing password account, different email addresses, and an already-linked provider in a separate Clerk test instance.

## Merging two existing Buddies profiles

Open **Account → Merge existing profiles** from the profile to keep. Verify it with Clerk, sign out, then sign in to the other existing profile in the same browser within ten minutes. Review the names, emails and counts, complete Clerk's recent verification if prompted, and confirm the merge. If the second sign-in needs its normal social-login review, complete that review and return to the merge page.

The merge keeps the first Buddies profile and maps the second Clerk identity to it. Each identity remains separate in Clerk, so either original sign-in method opens the same Buddies profile. The Account login page shows verified providers from both identities. Users must sign in again after the merge. Old sessions are rejected using Clerk session creation times.

The database transfers dogs, messages, memberships and other user references in one transaction. It combines privacy settings conservatively and retains the second profile's details in **Profile merge history**. Both profiles' API tokens are revoked. The second profile's dog share links are revoked and its Meta connections require reconnection.

When the two profiles have a buddy link or request between them, the preview asks for consent to archive those records because they would become self-links. Duplicate requests to the same third profile with the same status are also archived, with their notifications retained. The preview lists conflicting dog, conversation, and group roles and event responses. Choose one of the two existing values for each conflict. Roles can grant access to shared records. The transaction validates the choices against current data and saves them in merge history. Refresh the preview if membership details change. Blocks, differing request statuses, unrecognized membership values, administrator profiles, and unknown database references stop the merge for support review. A failed transaction leaves the records unchanged. If the result cannot be confirmed, check merge history before retrying.

The merge is permanent. Take a database backup before deployment. Reversing a completed merge requires an assisted database recovery, including identity mappings and transferred records. The migration is additive until a user explicitly confirms a merge. Deploy the migration and application together. Clerk email-code verification and the relevant sign-in methods must be enabled. Test both provider orders in a separate Clerk test instance and database, including cancellation, expired verification, existing sessions, and a fresh sign-in with each original method.
