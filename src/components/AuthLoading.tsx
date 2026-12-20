'use client';

export default function AuthLoading() {
  return (
    <div className="grid max-w-sm gap-3 rounded-xl border bg-white p-5 text-center">
      <p role="status">Loading secure sign-in…</p>
      <p className="text-sm text-slate-600">If the form does not appear, reload the page.</p>
      <button type="button" className="rounded-lg border px-4 py-2" onClick={() => window.location.reload()}>
        Reload sign-in
      </button>
    </div>
  );
}
