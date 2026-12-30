'use client';

import { useState } from 'react';

export default function Store() {
  const [message, setMessage] = useState('');
  function open(action: string) {
    const store = (window as Window & { webkit?: { messageHandlers?: { store?: { postMessage: (action: string) => void } } } }).webkit?.messageHandlers?.store;
    if (store) store.postMessage(action);
    else setMessage('Open Buddies on iPhone to subscribe or restore purchases.');
  }
  return <div className="space-y-3">
    <button onClick={() => open('plans')} className="rounded-xl bg-teal-800 p-3 text-white">See plans and prices</button>
    <button onClick={() => open('restore')} className="p-3 underline">Restore purchases</button>
    <p role="status">{message}</p>
  </div>;
}
