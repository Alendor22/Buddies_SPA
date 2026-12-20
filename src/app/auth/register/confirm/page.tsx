import { redirect } from 'next/navigation';

// Legacy URLs must never create or modify a profile from query parameters.
export default function RegisterConfirmPage() {
  redirect('/sign-up');
}
