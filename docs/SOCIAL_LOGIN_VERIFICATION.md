# Social sign-in verification

Buddies uses Clerk for Google and Facebook authentication. One Clerk identity maps to one Buddies user and its dogs, messages and other records.

## Connecting a login

A first social sign-in asks whether to create a new profile or sign in to an existing one. To connect an existing profile, sign in with the original method and open Account → Google and Facebook logins. Select the provider to connect and complete its OAuth flow. Buddies then asks for an email code and an explicit confirmation. The profile remains locked until the connection is confirmed.

Clerk can automatically associate providers with the same verified email during sign-in. When a newly associated provider reaches Buddies, the same review applies. If the user declines, they can remove the unconfirmed login when another sign-in method remains, or manage connections in Clerk's account panel before signing out.

For different email addresses, sign in to the original Buddies profile and connect the other provider from Account. If a provider is already attached to a separate Clerk identity, do not merge records by email. The user must resolve that identity with Clerk support before reconnecting it.

## Deployment

The additive `20261220170000_social_login_verification` migration stores approved provider account IDs. Existing social users without recorded approvals will complete the review once. Enable Google and Facebook, required verified email, and email-code verification in the appropriate Clerk instance. The app's Meta business connection remains separate from Facebook sign-in.

Test both provider orders, cancellation, an existing password account, different email addresses, and an already-linked provider in a separate Clerk test instance.
