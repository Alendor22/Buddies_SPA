import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LegacyWalkPage from '@/app/dashboard/walks/new/page';
import WalksPage from '@/app/dashboard/walks/page';
import { UI_ROUTES } from '@/lib/uiRoutes';

vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error('redirect:' + path); }
}));
vi.mock('@/lib/walkVisibility', () => ({ walkParticipantWhere: () => ({}) }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => ({ id: 'owner' }) }));
vi.mock('@/lib/db', () => ({
  prisma: {
    walk: { findMany: async () => [] },
    walkInvitation: { findMany: async () => [] }
  }
}));

describe('walk dashboard', () => {
  it('redirects old creation bookmarks to the walk list', () => {
    expect(LegacyWalkPage).toThrow('redirect:/dashboard/walks');
    expect(Object.values(UI_ROUTES)).not.toContain('/dashboard/walks/new');
  });

  it('keeps invitations and removes the composer from the empty state', async () => {
    const page = await WalksPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('id="walk-invitations"');
    expect(html).toContain('No walks yet');
    expect(html).not.toMatch(/walks\/new|create walk|composer/i);
  });
});
