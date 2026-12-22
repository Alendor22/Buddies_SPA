'use client';

import { useEffect } from 'react';
import { useAuth } from '@clerk/nextjs';
import { Analytics } from '@vercel/analytics/next';
import type { BeforeSendEvent } from '@vercel/analytics';
import { completeAttempt } from '@/lib/authRecovery';

export function redactAuthUrl(event: BeforeSendEvent) {
  const url = new URL(event.url, window.location.origin);
  if (event.type === 'event' || /^\/(sign-in|sign-up|account|auth)(\/|$)/.test(url.pathname)) {
    url.search = '';
    url.hash = '';
    return { ...event, url: url.href };
  }
  return event;
}

export default function AuthAnalytics() {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => {
    if (isLoaded && isSignedIn) completeAttempt();
  }, [isLoaded, isSignedIn]);
  return <Analytics beforeSend={redactAuthUrl} />;
}
