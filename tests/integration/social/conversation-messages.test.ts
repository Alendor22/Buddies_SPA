import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonRequest } from '../../support/next-request';

const mocks = vi.hoisted(() => ({
  user: vi.fn(), member: vi.fn(), peers: vi.fn(), blocked: vi.fn(), messages: vi.fn(), send: vi.fn(),
  notify: vi.fn(), publish: vi.fn(),
  prisma: { conversation: { findUnique: vi.fn() }, dog: { findFirst: vi.fn(), findMany: vi.fn() } }
}));
// Exercise the full web pack contract in both builds, then the iOS restriction below.
const profile = vi.hoisted(() => ({ mobile: false }));
vi.mock('@/lib/release', async importOriginal => {
  const release = await importOriginal<typeof import('@/lib/release')>();
  return { ...release, allowsChat: (kind: string) => release.allowsChat(kind, profile.mobile) };
});
vi.mock('@/lib/auth', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/social/repository', () => ({
  isConversationMember: mocks.member, getConversationPeers: mocks.peers, listBlockedUserIds: mocks.blocked,
  listMessages: mocks.messages, sendMessage: mocks.send
}));
vi.mock('@/lib/notifications', () => ({ createNotification: mocks.notify }));
vi.mock('@/lib/realtimeServer', () => ({ publishRealtime: mocks.publish }));

import { GET, POST } from '@/app/api/social/conversations/[id]/messages/route';

const context = { params: Promise.resolve({ id: 'thread-1' }) };

beforeEach(() => {
  mocks.user.mockResolvedValue({ id: 'user-1' });
  mocks.member.mockResolvedValue(true);
  mocks.peers.mockResolvedValue([]);
  mocks.blocked.mockResolvedValue([]);
  mocks.messages.mockResolvedValue([]);
  mocks.prisma.conversation.findUnique.mockResolvedValue({ kind: 'PACK', title: 'Pack', dogPack: { members: [{ dogId: 'dog-1' }] } });
  mocks.prisma.dog.findFirst.mockResolvedValue({ id: 'dog-1', name: 'Cow face', slug: 'cow-face', photoUrl: null });
  mocks.send.mockResolvedValue('message-1');
  mocks.publish.mockResolvedValue(undefined);
});

describe('conversation messages', () => {
  it('allows a pack creator to post before other members join', async () => {
    const response = await POST(jsonRequest('/api/social/conversations/thread-1/messages', {
      body: 'Hi', senderDogId: 'dog-1', recipientDogId: null
    }), context);
    expect(response.status).toBe(201);
    expect(mocks.send).toHaveBeenCalledWith('thread-1', 'user-1', 'Hi', 'dog-1', null, []);
    expect(mocks.notify).not.toHaveBeenCalled();
    expect(mocks.prisma.dog.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'dog-1', OR: expect.any(Array) })
    }));
  });

  it('notifies joined members for group messages', async () => {
    mocks.peers.mockResolvedValue([{ userId: 'user-2', allowMessages: false }]);
    mocks.notify.mockResolvedValue({ id: 'notification-1', userId: 'user-2', href: '/messages', title: 'New message', body: 'Hi' });
    const response = await POST(jsonRequest('/api/social/conversations/thread-1/messages', {
      body: 'Hi', senderDogId: 'dog-1'
    }), context);
    expect(response.status).toBe(201);
    expect(mocks.send).toHaveBeenCalledWith('thread-1', 'user-1', 'Hi', 'dog-1', null, ['user-2']);
    expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-2' }));
  });

  it('returns the number of other members when loading a pack', async () => {
    const response = await GET(jsonRequest('/api/social/conversations/thread-1/messages', {}), context);
    expect(await response.json()).toMatchObject({ kind: 'PACK', packSenderIds: ['dog-1'], peerCount: 0, peerDogs: [], messages: [] });
  });

  it('requires a recipient in direct conversations', async () => {
    mocks.prisma.conversation.findUnique.mockResolvedValue({ kind: 'DIRECT' });
    mocks.peers.mockResolvedValue([{ userId: 'user-2', allowMessages: true }]);
    const response = await POST(jsonRequest('/api/social/conversations/thread-1/messages', {
      body: 'Hi', senderDogId: 'dog-1'
    }), context);
    expect(response.status).toBe(400);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('rejects a managed dog outside this pack', async () => {
    const response = await POST(jsonRequest('/api/social/conversations/thread-1/messages', {
      body: 'Hi', senderDogId: 'other-dog'
    }), context);
    expect(response.status).toBe(403);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('rejects a dog the user does not manage', async () => {
    mocks.prisma.dog.findFirst.mockResolvedValue(null);
    const response = await POST(jsonRequest('/api/social/conversations/thread-1/messages', {
      body: 'Hi', senderDogId: 'dog-1'
    }), context);
    expect(response.status).toBe(403);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('rejects nonmembers before sending', async () => {
    mocks.member.mockResolvedValue(false);
    const response = await POST(jsonRequest('/api/social/conversations/thread-1/messages', {
      body: 'Hi', senderDogId: 'dog-1'
    }), context);
    expect(response.status).toBe(404);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

it.each(['PACK', 'EVENT'])('blocks %s reads and writes in the iOS release', async kind => {
  profile.mobile = true;
  mocks.prisma.conversation.findUnique.mockResolvedValue({ kind });
  try {
    const request = () => jsonRequest('/api/social/conversations/thread-1/messages', { body: 'Hi', senderDogId: 'dog-1' });
    expect((await GET(request(), context)).status).toBe(404);
    expect((await POST(request(), context)).status).toBe(404);
    expect(mocks.messages).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  } finally {
    profile.mobile = false;
  }
});
