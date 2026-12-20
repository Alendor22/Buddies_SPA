import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { authReturnPath } from '@/lib/authEntry';

export async function redirectSignedInAuthEntry(segments: string[] | undefined, returnTo: unknown) {
  // Clerk handles nested steps such as OAuth callbacks and session tasks.
  if (segments?.length) return;
  const { userId } = await auth();
  if (userId) redirect(authReturnPath(returnTo));
}
