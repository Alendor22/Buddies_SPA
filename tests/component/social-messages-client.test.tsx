// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SocialMessagesClient from '@/components/social/SocialMessagesClient';

vi.mock('@/lib/realtime', () => ({
  getRealtimeClient: () => { throw new Error('Realtime unavailable'); },
  channels: { conversation: (id: string) => id, conversationTyping: (id: string) => id }
}));

const dogs = [{ id: 'dog-1', name: 'Cow face', ownerId: 'user-1' }];
const pack = { id: 'thread-1', kind: 'PACK', title: 'Pack: Stuy Bullies', peerId: null, peerName: null, lastBody: null, lastMessageAt: null };
const direct = { ...pack, kind: 'DIRECT', title: null, peerId: 'user-2', peerName: 'Rex' };
const fetchMock = vi.fn();
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function setupFetch(kind: 'PACK' | 'EVENT' | 'DIRECT', post = () => json({ messageId: 'message-1' }, 201)) {
  fetchMock.mockImplementation((url: string, options?: RequestInit) => {
    if (url === '/api/social/conversations') return Promise.resolve(json({ conversations: [kind === 'DIRECT' ? direct : { ...pack, kind }] }));
    if (url === '/api/social/conversations/thread-1/messages') {
      if (options?.method === 'POST') return Promise.resolve().then(post);
      return Promise.resolve(json({
        packSenderIds: ['dog-1'], messages: [], peerCount: kind === 'DIRECT' ? 1 : 0,
        peerDogs: kind === 'DIRECT' ? [{ id: 'dog-2', name: 'Rex', ownerId: 'user-2' }] : []
      }));
    }
    return Promise.resolve(json({}, 404));
  });
}

beforeEach(() => { vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('social message composer', () => {
  it.each(['PACK', 'EVENT'] as const)('sends to a %s without an individual recipient', async (kind) => {
    setupFetch(kind);
    render(<SocialMessagesClient userId="user-1" dogs={dogs} initialConversationId="thread-1" />);
    await screen.findByText(/No other members have joined yet/);
    expect(screen.queryByText('To')).toBeNull();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/social/conversations/thread-1/messages', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ body: 'Hi', senderDogId: 'dog-1', recipientDogId: null })
    })));
    await waitFor(() => expect((screen.getByLabelText('Message') as HTMLInputElement).value).toBe(''));
  });

  it('defaults to the accepted dog and hides unrelated managed dogs', async () => {
    setupFetch('PACK');
    render(<SocialMessagesClient userId="user-1" dogs={[{ ...dogs[0], id: 'other', name: 'Cocoa' }, ...dogs]} initialConversationId="thread-1" />);
    await screen.findByText(/No other members have joined yet/);
    expect((screen.getByLabelText('From') as HTMLSelectElement).value).toBe('dog-1');
    expect(screen.queryByRole('option', { name: 'Cocoa' })).toBeNull();
  });

  it('opens a pack link even when it is outside the conversation list', async () => {
    fetchMock.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/social/conversations') return Promise.resolve(json({ conversations: [] }));
      if (options?.method === 'POST') return Promise.resolve(json({ messageId: 'message-1' }, 201));
      return Promise.resolve(json({ kind: 'PACK', packSenderIds: ['dog-1'], title: 'Pack: Stuy Bullies', messages: [], peerDogs: [], peerCount: 0 }));
    });
    render(<SocialMessagesClient userId="user-1" dogs={dogs} initialConversationId="thread-1" />);
    await screen.findByText(/No other members have joined yet/);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/social/conversations/thread-1/messages', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ body: 'Hi', senderDogId: 'dog-1', recipientDogId: null })
    })));
  });

  it('shows a retry when the conversation cannot be loaded', async () => {
    fetchMock.mockImplementation((url: string) => Promise.resolve(
      url === '/api/social/conversations' ? json({ conversations: [pack] }) : json({ error: 'Unavailable' }, 503)
    ));
    render(<SocialMessagesClient userId="user-1" dogs={dogs} initialConversationId="thread-1" />);
    expect((await screen.findByRole('alert')).textContent).toContain('This conversation could not be loaded.');
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('requires and sends a recipient dog for direct conversations', async () => {
    setupFetch('DIRECT');
    render(<SocialMessagesClient userId="user-1" dogs={dogs} initialConversationId="thread-1" />);
    await screen.findByText('Messaging Rex');
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/social/conversations/thread-1/messages', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ body: 'Hello', senderDogId: 'dog-1', recipientDogId: 'dog-2' })
    })));
  });

  it('shows server errors and keeps the draft for retry', async () => {
    setupFetch('PACK', () => json({ error: 'Conversation is not available.' }, 403));
    render(<SocialMessagesClient userId="user-1" dogs={dogs} initialConversationId="thread-1" />);
    await screen.findByText(/No other members have joined yet/);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Conversation is not available.');
    expect((screen.getByLabelText('Message') as HTMLInputElement).value).toBe('Hi');
  });

  it('shows a network failure and keeps the draft', async () => {
    setupFetch('PACK', () => { throw new Error('Network unavailable'); });
    render(<SocialMessagesClient userId="user-1" dogs={dogs} initialConversationId="thread-1" />);
    await screen.findByText(/No other members have joined yet/);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Network unavailable');
    expect((screen.getByLabelText('Message') as HTMLInputElement).value).toBe('Hi');
  });
});
