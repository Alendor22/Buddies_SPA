// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  start: vi.fn(), complete: vi.fn(), cancel: vi.fn(), signOut: vi.fn(), refresh: vi.fn()
}));
vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({ signOut: mocks.signOut }), useReverification: (action: unknown) => action
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }) }));
vi.mock('@/app/account/merge/actions', () => ({
  startAccountMerge: mocks.start, completeAccountMerge: mocks.complete, cancelAccountMerge: mocks.cancel
}));
import MergeControls from '@/components/MergeControls';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.start.mockResolvedValue({ ok: true });
  mocks.complete.mockResolvedValue({ ok: true });
  mocks.cancel.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe('merge confirmation controls', () => {
  it('starts verification without merging and offers cancellation', async () => {
    render(<MergeControls stage="start" signedIn currentName="Primary" currentEmail="p@example.test"
      memberships={[]} counts={{ dogs: 0, conversations: 0 }} hasIntent={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Verify and start merge' }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation of the previewed second identity', async () => {
    render(<MergeControls stage="confirm" signedIn primaryName="Primary" primaryEmail="p@example.test"
      currentName="Source" currentEmail="s@example.test" sourceId="source" sourceClerkId="clerk-source"
      memberships={[]} counts={{ dogs: 2, conversations: 3 }} hasIntent />);
    expect(screen.getByText('2 dogs and 3 conversations on the second profile.')).toBeTruthy();
    expect(mocks.complete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Verify and merge profiles' }));
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith('source', 'clerk-source', false, []));
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ redirectUrl: '/sign-in' }));
  });

  it('requires consent to archive direct buddy links', async () => {
    render(<MergeControls stage="confirm" signedIn sourceId="source" sourceClerkId="clerk-source"
      memberships={[]} counts={{ dogs: 0, conversations: 0 }} directRelationships={2} hasIntent />);
    const merge = screen.getByRole('button', { name: 'Verify and merge profiles' });
    expect(merge).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /archive the buddy links/i }));
    expect(merge).toBeEnabled();
    fireEvent.click(merge);
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith('source', 'clerk-source', true, []));
  });

  it('requires a choice for every overlapping membership', async () => {
    const memberships = [
      { kind: 'conversation' as const, resourceId: 'chat', label: 'Walk chat', primaryValue: 'MEMBER', sourceValue: 'OWNER', reviewable: true },
      { kind: 'event' as const, resourceId: 'event', label: 'Park walk', primaryValue: 'GOING', sourceValue: 'DECLINED', reviewable: true }
    ];
    render(<MergeControls stage="confirm" signedIn sourceId="source" sourceClerkId="clerk-source"
      memberships={memberships} counts={{ dogs: 0, conversations: 1 }} hasIntent />);
    const merge = screen.getByRole('button', { name: 'Verify and merge profiles' });
    expect(merge).toBeDisabled();
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'OWNER' } });
    expect(merge).toBeDisabled();
    fireEvent.change(selects[1], { target: { value: 'DECLINED' } });
    expect(merge).toBeEnabled();
    fireEvent.click(merge);
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith('source', 'clerk-source', false, [
      { kind: 'conversation', resourceId: 'chat', primaryValue: 'MEMBER', sourceValue: 'OWNER', value: 'OWNER' },
      { kind: 'event', resourceId: 'event', primaryValue: 'GOING', sourceValue: 'DECLINED', value: 'DECLINED' }
    ]));
  });

  it('blocks merging when an unknown role needs review', () => {
    render(<MergeControls stage="confirm" signedIn sourceId="source" sourceClerkId="clerk-source"
      memberships={[{ kind: 'group', resourceId: 'group', label: 'Group', primaryValue: 'OWNER', sourceValue: 'UNKNOWN', reviewable: false }]}
      counts={{ dogs: 0, conversations: 0 }} hasIntent />);
    expect(screen.getByRole('alert')).toHaveTextContent('support review');
    expect(screen.getByRole('button', { name: 'Verify and merge profiles' })).toBeDisabled();
  });

  it('blocks merging when a safety block exists', () => {
    render(<MergeControls stage="confirm" signedIn sourceId="source" sourceClerkId="clerk-source"
      memberships={[]} counts={{ dogs: 0, conversations: 0 }} hasBlock hasIntent />);
    expect(screen.getByRole('alert')).toHaveTextContent('safety review');
    expect(screen.getByRole('button', { name: 'Verify and merge profiles' })).toBeDisabled();
  });

  it('leaves the user signed in and shows a safe error when merging fails', async () => {
    mocks.complete.mockResolvedValue({ ok: false, error: 'No changes were made.' });
    render(<MergeControls stage="confirm" signedIn sourceId="source" sourceClerkId="clerk-source"
      memberships={[]} counts={{ dogs: 0, conversations: 0 }} hasIntent />);
    fireEvent.click(screen.getByRole('button', { name: 'Verify and merge profiles' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No changes were made.');
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});
