import { it, expect, vi } from 'vitest';
import { GET, POST } from '@/app/api/billing/route';
import { GET as download } from '@/app/api/plus/route';
const mocks = vi.hoisted(() => ({ user: vi.fn(), item: vi.fn(), restore: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/db', () => ({ prisma: { careItem: { findFirst: mocks.item } } }));
vi.mock('@/lib/billing/service', () => ({ restore: mocks.restore }));
const url = 'https://example.test/api/plus?id=record';
it('requires login before accessing billing and documents', async () => {
  mocks.user.mockResolvedValue(null);
  expect((await GET()).status).toBe(401);
  expect((await download(new Request(url))).status).toBe(401);
  expect(mocks.item).not.toHaveBeenCalled();
});
it('serves only owned records and keeps downloads private after expiry', async () => {
  mocks.user.mockResolvedValue({ id: 'owner' });
  mocks.item.mockResolvedValue({ content: new Uint8Array([1]) });
  const result = await download(new Request(url));
  expect(mocks.item).toHaveBeenCalledWith({ where: { ownerId: 'owner', id: 'record' } });
  expect(result.headers.get('cache-control')).toContain('no-store');
  expect(result.status).toBe(200);
});
it('never accepts a client-selected owner or plan', async () => {
  mocks.user.mockResolvedValue({ id: 'owner' });
  mocks.restore.mockResolvedValue(null);
  const response = await POST(new Request('https://example.test/api/billing', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'restore', originalTransactionId: '123', userId: 'other', plan: 'plus' })
  }));
  expect(mocks.restore).toHaveBeenCalledWith('owner', '123');
  expect(response.status).toBe(403);
});
