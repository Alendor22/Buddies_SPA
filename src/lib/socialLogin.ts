export type SocialProvider = 'google' | 'facebook';

type ExternalLogin = {
  id: string;
  externalAccountId?: string;
  provider: string;
  verification?: { status: string } | null;
};

export type SocialLogin = { id: string; provider: SocialProvider };

export function verifiedSocialLogins(accounts: ExternalLogin[]): SocialLogin[] {
  const seen = new Set<string>();
  return accounts.flatMap((account) => {
    const provider = account.provider.replace(/^oauth_/, '');
    const id = account.externalAccountId ?? account.id;
    if ((provider !== 'google' && provider !== 'facebook') || account.verification?.status !== 'verified' || !id || seen.has(id)) return [];
    seen.add(id);
    return [{ id, provider }];
  });
}

export function pendingSocialLogins(accounts: SocialLogin[], approvedIds: string[]) {
  return accounts.filter((account) => !approvedIds.includes(account.id));
}

export function sameSocialLoginIds(left: string[], right: string[]) {
  return left.length === right.length && new Set(left).size === left.length &&
    left.every((id) => right.includes(id));
}

export function socialProviderLabel(provider: SocialProvider) {
  return provider === 'google' ? 'Google' : 'Facebook';
}
