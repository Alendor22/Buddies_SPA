import { SignIn } from '@clerk/nextjs';

export default function SignInPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 px-4 py-10">
      <SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" />
      <p className="max-w-md text-center text-sm text-slate-600">Already have a Buddies profile? Sign in with your original method, then connect Google or Facebook in Account settings.</p>
    </main>
  );
}
