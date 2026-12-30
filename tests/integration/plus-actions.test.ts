import { beforeEach, expect, it, vi } from 'vitest';
import { remove, save } from '@/app/dashboard/plus/actions';

const mock = vi.hoisted(() => ({
  dog: vi.fn(), canUse: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), member: vi.fn()
}));
vi.mock('@/lib/auth', () => ({ requireCurrentUser: async () => ({ id: 'owner' }) }));
vi.mock('@/lib/billing/service', () => ({ canUse: mock.canUse }));
vi.mock('@/lib/db', () => ({ prisma: {
  dog: { findFirst: mock.dog }, user: { findFirst: mock.member },
  careItem: { create: mock.create, deleteMany: mock.deleteMany }
} }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(path); } }));

beforeEach(() => {
  vi.clearAllMocks();
  mock.dog.mockResolvedValue({ id: 'dog' });
  mock.canUse.mockResolvedValue(true);
});
function form(kind: string) {
  const data = new FormData();
  data.set('dogId', 'dog');
  data.set('kind', kind);
  data.set('title', 'Reminder');
  data.set('due', '2099-01-01');
  return data;
}
it.each(['healthReminders','caregiverAccess','documentStorage'])('checks %s on the server', async kind => {
  mock.canUse.mockResolvedValue(false);
  await expect(save(form(kind))).rejects.toThrow('error=plan');
  expect(mock.dog).toHaveBeenCalledWith({ where: { id: 'dog', ownerId: 'owner' } });
  expect(mock.create).not.toHaveBeenCalled();
});
it('rejects an unowned dog before consulting Apple', async () => {
  mock.dog.mockResolvedValue(null);
  await expect(save(form('healthReminders'))).rejects.toThrow('error=dog');
  expect(mock.canUse).not.toHaveBeenCalled();
});
it('keeps deletion available without a paid plan', async () => {
  const data = new FormData();
  data.set('id', 'file');
  await expect(remove(data)).rejects.toThrow('/dashboard/plus');
  expect(mock.deleteMany).toHaveBeenCalledWith({ where: { id: 'file', ownerId: 'owner' } });
  expect(mock.canUse).not.toHaveBeenCalled();
});
it('accepts a valid reminder and refuses a missing file', async () => {
  await expect(save(form('healthReminders'))).rejects.toThrow('/dashboard/plus');
  expect(mock.create).toHaveBeenCalledWith({ data: expect.objectContaining({ kind: 'healthReminders', ownerId: 'owner' }) });
  await expect(save(form('documentStorage'))).rejects.toThrow('error=file');
  expect(mock.create).toHaveBeenCalledTimes(1);
});
