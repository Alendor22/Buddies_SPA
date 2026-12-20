'use client';

import { useClerk } from '@clerk/nextjs';

export default function ProfileSecurityButton() {
  const { openUserProfile } = useClerk();
  return (
    <button type="button" onClick={() => openUserProfile()}
      className="rounded-lg border px-4 py-3 text-left font-medium">
      Manage email, password and security
    </button>
  );
}
