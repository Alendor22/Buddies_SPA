'use client';
import { iosRelease } from '@/lib/release';

import type * as Ably from 'ably';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRealtimeClient } from '@/lib/realtime';
import { channels } from '@/lib/realtime';

// Realtime is optional (Ably may be unconfigured). While it is not live, the active
// thread reconciles from the database on this interval instead.
const FALLBACK_POLL_MS = 30000;

// The token capability lists conversation channels as of issue time. Fetch a fresh token
// so channels for conversations created since then become subscribable.
function reauthorizeRealtime() {
  try {
    return getRealtimeClient().auth.authorize().then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

type Dog = { id: string; name: string; ownerId: string; photoUrl?: string | null; breed?: string | null };
type Conversation = { id: string; kind: string; title: string | null; peerId: string | null; peerName: string | null; lastBody: string | null; lastMessageAt: string | null };
type Message = { id: string; senderId: string; senderDogId: string | null; senderDogName: string | null; recipientDogId: string | null; recipientDogName: string | null; body: string; createdAt: string };

export default function SocialMessagesClient({ userId, dogs, initialSearch = '', initialConversationId = '' }: { userId: string; dogs: Dog[]; initialSearch?: string; initialConversationId?: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId || null);
  const activeIdRef = useRef(activeId);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesConversationId, setMessagesConversationId] = useState<string | null>(null);
  const [query, setQuery] = useState(initialSearch);
  const [results, setResults] = useState<Dog[]>([]);
  const [searching, setSearching] = useState(false);
  const [chosenSender, setChosenSender] = useState('');
  const [packSenderIds, setPackSenderIds] = useState<string[]>([]);
  const [peerDogs, setPeerDogs] = useState<Dog[]>([]);
  const [recipientDogId, setRecipientDogId] = useState('');
  const preferredRecipientDogId = useRef('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [listError, setListError] = useState('');
  const [otherMemberCount, setOtherMemberCount] = useState<number | null>(null);
  const [threadDetails, setThreadDetails] = useState<Conversation | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [peerTypingConversationId, setPeerTypingConversationId] = useState<string | null>(null);

  const refreshConversations = useCallback(async () => {
    try {
      const response = await fetch('/api/social/conversations', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setConversations(data.conversations ?? []);
      setListError('');
    } catch {
      setListError('Conversations could not be loaded. Please retry.');
    }
  }, []);

  const refreshMessages = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/social/conversations/${id}/messages`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (activeIdRef.current !== id) return;
      setPackSenderIds(data.packSenderIds ?? []);
      setMessages(data.messages ?? []);
      setMessagesConversationId(id);
      setOtherMemberCount(typeof data.peerCount === 'number' ? data.peerCount : null);
      if (typeof data.kind === 'string') {
        setThreadDetails({ id, kind: data.kind, title: data.title ?? null, peerId: null, peerName: null, lastBody: null, lastMessageAt: null });
      }
      setLoadError('');
      const availableDogs = data.peerDogs ?? [];
      setPeerDogs(availableDogs);
      setRecipientDogId((current) => {
        const preferred = preferredRecipientDogId.current;
        preferredRecipientDogId.current = '';
        return availableDogs.some((dog: Dog) => dog.id === preferred) ? preferred : availableDogs.some((dog: Dog) => dog.id === current) ? current : availableDogs[0]?.id ?? '';
      });
    } catch {
      if (activeIdRef.current === id) setLoadError('This conversation could not be loaded. Please retry.');
    }
  }, []);

  function selectConversation(conversationId: string) {
    activeIdRef.current = conversationId;
    setMessages([]);
    setMessagesConversationId(null);
    setOtherMemberCount(null);
    setChosenSender('');
    setPackSenderIds([]);
    setThreadDetails(null);
    setLoadError('');
    setPeerDogs([]);
    setRecipientDogId('');
    setBody('');
    setError('');
    setActiveId(conversationId);
  }

  useEffect(() => {
    async function loadConversations() {
      await refreshConversations();
    }
    void loadConversations();
  }, [refreshConversations]);
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshConversations();
    };
    const timer = window.setInterval(refreshWhenVisible, FALLBACK_POLL_MS);
    return () => window.clearInterval(timer);
  }, [refreshConversations]);
  useEffect(() => {
    async function loadMessages() {
      if (activeId) await refreshMessages(activeId);
    }
    void loadMessages();
  }, [activeId, refreshMessages]);

  useEffect(() => {
    if (!activeId) return;
    let channel: Ably.RealtimeChannel | null = null;
    let disposed = false;
    const onTyping = (message: Ably.Message) => {
      const data = (message.data ?? {}) as { userId?: string; active?: boolean };
      if (disposed || data.userId === userId) return;
      setPeerTypingConversationId((current) => {
        if (data.active) return activeId;
        return current === activeId ? null : current;
      });
      if (data.active) window.setTimeout(() => {
        if (!disposed) {
          setPeerTypingConversationId((current) => current === activeId ? null : current);
        }
      }, 2200);
    };
    try {
      channel = getRealtimeClient().channels.get(channels.conversationTyping(activeId));
      void channel.subscribe('typing', onTyping);
    } catch {
      channel = null;
    }
    return () => {
      disposed = true;
      channel?.unsubscribe('typing', onTyping);
    };
  }, [activeId, userId]);

  useEffect(() => {
    if (!activeId || !body.trim()) return;
    let channel: Ably.RealtimeChannel | null = null;
    try {
      channel = getRealtimeClient().channels.get(channels.conversationTyping(activeId));
      void channel.publish('typing', { userId, active: true });
      const timer = window.setTimeout(() => {
        void channel?.publish('typing', { userId, active: false });
      }, 1600);
      return () => {
        window.clearTimeout(timer);
        void channel?.publish('typing', { userId, active: false });
      };
    } catch {
      return;
    }
  }, [activeId, body, userId]);

  useEffect(() => {
    if (!activeId) return;
    const reconcile = () => { void refreshMessages(activeId); void refreshConversations(); };

    let client: Ably.Realtime | null = null;
    let channel: Ably.RealtimeChannel | null = null;
    let disposed = false;
    try {
      const realtime = getRealtimeClient();
      const target = realtime.channels.get(channels.conversation(activeId));
      client = realtime;
      channel = target;
      void target.subscribe('message.created', reconcile).catch(async () => {
        // Most likely a conversation newer than the current token: refresh once and retry.
        if (disposed || !(await reauthorizeRealtime()) || disposed) return;
        await target.subscribe('message.created', reconcile).catch(() => {
          // Still not attached; the polling fallback below keeps the thread current.
        });
      });
      realtime.connection.on('connected', reconcile);
    } catch {
      client = null;
      channel = null;
    }

    const live = () => client?.connection.state === 'connected' && channel?.state === 'attached';
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !live()) reconcile();
    }, FALLBACK_POLL_MS);
    const onVisibility = () => { if (document.visibilityState === 'visible') reconcile(); };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.clearInterval(poll);
      channel?.unsubscribe('message.created', reconcile);
      client?.connection.off('connected', reconcile);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeId, refreshConversations, refreshMessages]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      try {
        const response = await fetch(`/api/social/discovery?q=${encodeURIComponent(query.trim())}`, { cache: 'no-store', signal: controller.signal });
        if (response.ok) setResults((await response.json()).dogs ?? []);
        else setResults([]);
      } catch {
        if (!controller.signal.aborted) setResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  async function startConversation(dog: Dog) {
    setError('');
    const response = await fetch('/api/social/conversations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberId: dog.ownerId }) });
    const data = await response.json();
    if (!response.ok) return setError(data.error ?? 'Unable to start conversation.');
    // A new conversation's channel is not in the current token's capability yet.
    void reauthorizeRealtime();
    preferredRecipientDogId.current = dog.id;
    selectConversation(data.conversationId);
    setQuery(''); setResults([]);
    await refreshConversations();
  }

  const active = useMemo(
    () => conversations.find((item) => item.id === activeId) ?? (threadDetails?.id === activeId ? threadDetails : undefined),
    [conversations, activeId, threadDetails]
  );
  const peerTyping = Boolean(activeId && peerTypingConversationId === activeId);
  const visibleMessages = messagesConversationId === activeId ? messages : [];
  const isGroupConversation = active?.kind === 'PACK' || active?.kind === 'EVENT';
  const senders = active?.kind === 'PACK' ? dogs.filter(dog => packSenderIds.includes(dog.id)) : dogs;
  const senderDogId = senders.find(dog => dog.id === chosenSender)?.id ?? senders[0]?.id ?? '';
  const conversationReady = Boolean(active && messagesConversationId === activeId);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sendingRef.current) return;
    setError('');
    if (!activeId || !conversationReady) return setError('Wait for the conversation to load before sending.');
    if (!body.trim()) return setError('Enter a message before sending.');
    if (!senderDogId) return setError('Select a dog profile before sending.');
    if (!isGroupConversation && !recipientDogId) return setError('Select a recipient dog before sending.');

    const conversationId = activeId;
    sendingRef.current = true;
    setSending(true);
    try {
      const response = await fetch(`/api/social/conversations/${conversationId}/messages`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body, senderDogId, recipientDogId: isGroupConversation ? null : recipientDogId })
      });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok || !data) throw new Error(data?.error ?? 'Unable to send your message. Please try again.');
      if (activeIdRef.current === conversationId) setBody('');
      await Promise.all([refreshMessages(conversationId), refreshConversations()]);
    } catch (err) {
      if (activeIdRef.current === conversationId) {
        setError(err instanceof Error ? err.message : 'Unable to send your message. Please try again.');
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return <div className="mt-8 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
    <aside className="min-w-0 rounded-2xl border bg-white p-4 shadow-sm">
      {listError && <p role="alert" className="mb-3 text-sm text-red-700">{listError} <button type="button" className="underline" onClick={() => void refreshConversations()}>Retry</button></p>}
      <h2 className="font-semibold">New message</h2>
      <label className="mt-3 block text-sm font-medium">Dog to message<input aria-label="Search dogs or breeds" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dogs or breeds" className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
      {error && !activeId && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {query.trim() && searching && <p className="mt-2 text-sm text-slate-500" role="status">Searching dogs…</p>}
      {results.length > 0 && <div className="mt-2 grid gap-2">{results.map((dog) => <button key={dog.id} onClick={() => void startConversation(dog)} className="rounded-lg border p-3 text-left"><strong>{dog.name}</strong><span className="block text-sm text-slate-500">{dog.breed ?? 'Dog profile'}</span></button>)}</div>}
      {query.trim() && !searching && results.length === 0 && <p className="mt-2 text-sm text-slate-500">No dogs found. Check the spelling or try a breed.</p>}
      <h2 className="mt-6 font-semibold">Direct conversations</h2>
      <div className="mt-2 grid gap-2">{conversations.filter((conversation) => conversation.kind === 'DIRECT').map((conversation) => <button key={conversation.id} onClick={() => selectConversation(conversation.id)} className={`rounded-lg border p-3 text-left ${activeId === conversation.id ? 'bg-slate-100' : ''}`}><strong>{conversation.peerName ?? 'Buddy'}</strong><span className="block truncate text-sm text-slate-500">{conversation.lastBody ?? 'No messages yet'}</span></button>)}{!conversations.some((conversation) => conversation.kind === 'DIRECT') && <p className="text-sm text-slate-500">Start a message by searching for a dog above.</p>}</div>
      {!iosRelease && <><h2 className="mt-6 font-semibold">Packs & meetup chats</h2>
      <div className="mt-2 grid gap-2">{conversations.filter((conversation) => conversation.kind === 'PACK' || conversation.kind === 'EVENT').map((conversation) => <button key={conversation.id} onClick={() => selectConversation(conversation.id)} className={`rounded-lg border p-3 text-left ${activeId === conversation.id ? 'bg-slate-100' : ''}`}><strong>{conversation.title ?? conversation.peerName ?? 'Community chat'}</strong><span className="block truncate text-sm text-slate-500">{conversation.lastBody ?? 'No messages yet'}</span></button>)}{!conversations.some((conversation) => conversation.kind === 'PACK' || conversation.kind === 'EVENT') && <p className="text-sm text-slate-500">Pack and meetup conversations appear here when you join.</p>}</div></>}
    </aside>
    <section className="flex min-h-[520px] min-w-0 flex-col rounded-2xl border bg-white shadow-sm">
      <header className="border-b p-4"><h2 className="font-semibold">{active?.title ?? active?.peerName ?? 'Select a conversation'}</h2>{active && peerTyping ? <p className="mt-1 text-sm text-emerald-600" aria-live="polite">{active.peerName ?? 'A member'} is typing…</p> : null}{active && !isGroupConversation && peerDogs.length > 0 && <p className="mt-1 text-sm text-slate-500">Messaging {peerDogs.find((dog) => dog.id === recipientDogId)?.name ?? 'a dog'}</p>}</header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">{!activeId ? <div className="grid min-h-64 place-content-center text-center"><h3 className="font-semibold">Start a conversation</h3><p className="mt-1 text-sm text-slate-500">Search for a dog, or select a conversation to view its history.</p></div> : loadError ? <p role="alert" className="py-12 text-center text-sm text-red-700">{loadError} <button type="button" className="underline" onClick={() => void refreshMessages(activeId)}>Retry</button></p> : messagesConversationId !== activeId ? <p role="status" className="py-12 text-center text-sm text-slate-500">Loading conversation…</p> : visibleMessages.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">No messages in this conversation yet. Say hello.</p> : visibleMessages.map((message) => <div key={message.id} className={`max-w-[80%] break-words rounded-2xl px-4 py-3 ${message.senderId === userId ? 'ml-auto bg-slate-900 text-white' : 'bg-slate-100'}`}><div className="mb-1 text-xs opacity-70">{message.senderDogName ?? 'Dog'}{message.recipientDogName ? ` → ${message.recipientDogName}` : isGroupConversation ? ' → Group' : ''}</div><p>{message.body}</p></div>)}</div>
      {activeId && <form onSubmit={send} className="border-t p-4">
        <div className="mb-3 flex flex-wrap gap-3">
          <label className="min-w-0 text-sm">
            From
            <select value={senderDogId} onChange={(e) => setChosenSender(e.target.value)} className="ml-2 max-w-full rounded border px-2 py-1">
              {senders.map((dog) => <option key={dog.id} value={dog.id}>{dog.name}</option>)}
            </select>
          </label>
          {!isGroupConversation && <label className="min-w-0 text-sm">
            To
            <select value={recipientDogId} onChange={(e) => setRecipientDogId(e.target.value)} className="ml-2 max-w-full rounded border px-2 py-1">
              {peerDogs.map((dog) => <option key={dog.id} value={dog.id}>{dog.name}</option>)}
            </select>
          </label>}
          {isGroupConversation && <p className="self-center text-sm text-slate-500">Sending to everyone in this conversation</p>}
        </div>
        {isGroupConversation && otherMemberCount === 0 && <p className="mb-3 text-sm text-slate-600">
          No other members have joined yet. You can still post here.
          {active?.kind === 'PACK' && <> <a href="/dashboard/social#packs" className="underline">Invite dogs</a></>}
        </p>}
        {conversationReady && active?.kind === 'PACK' && !senderDogId && <p role="alert">None of your managed dogs have joined this pack.</p>}
        {conversationReady && !isGroupConversation && !peerDogs.length && <p className="mb-3 text-sm text-slate-600">No recipient dog is available for this conversation.</p>}
        <div className="flex gap-2">
          <input aria-label="Message" disabled={sending} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Message" className="min-w-0 flex-1 rounded-lg border px-3 py-2" />
          <button type="submit" disabled={sending || !conversationReady || !body.trim() || !senderDogId || (!isGroupConversation && !recipientDogId)} className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-40">
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      </form>}
    </section>
  </div>;
}
