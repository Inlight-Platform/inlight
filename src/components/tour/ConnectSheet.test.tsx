import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectSheet } from './ConnectSheet';
import { markTourSuggestionsDirty } from './tourSuggestionSnapshot';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  send: vi.fn(),
  suggestions: vi.fn(),
  receipt: vi.fn(),
  visible: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock('@/hooks/useConnectionRequests', () => ({
  useSendConnectionRequest: () => ({ mutateAsync: mocks.send }),
}));
vi.mock('./connectSuggestions', () => ({
  tourSuggestions: mocks.suggestions,
  hasOutgoingRequest: mocks.receipt,
  visibleTourPeople: mocks.visible,
  unavailablePeople: vi.fn().mockResolvedValue(new Set()),
}));

function renderSheet() {
  const onNext = vi.fn();
  const onBack = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ConnectSheet userId="tour-user" onBack={onBack} onNext={onNext} />
    </QueryClientProvider>,
  );
  return { onNext, onBack, ...view };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  mocks.send.mockReset().mockResolvedValue(undefined);
  mocks.suggestions.mockReset().mockResolvedValue([]);
  mocks.receipt.mockReset().mockResolvedValue(false);
  mocks.visible.mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

describe('ConnectSheet requests', () => {
  const people = [
    { user_id: 'alice', display_name: 'Alice', role: null, avatar_url: null },
    { user_id: 'bob', display_name: 'Bob', role: null, avatar_url: null },
  ];

  it('keeps suggestions visible and allows additional requests after success', async () => {
    mocks.suggestions.mockResolvedValue(people);
    const { onNext, onBack } = renderSheet();
    const invite = screen.getByRole('button', { name: 'Invite a friend' });
    expect(invite).toHaveClass('border-input');
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Alice' }));
    expect(await screen.findByRole('button', { name: 'Request sent to Alice' })).toBeDisabled();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect with Bob' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    expect(invite).toHaveClass('bg-gradient-to-r');
    expect(screen.queryByRole('dialog', { name: 'Invite a friend' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Connect with Bob' }));
    expect(await screen.findByRole('button', { name: 'Request sent to Bob' })).toBeDisabled();
    expect(mocks.send.mock.calls.map(([id]) => id)).toEqual(['alice', 'bob']);
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('shows a failure only on that row and permits retry', async () => {
    mocks.suggestions.mockResolvedValue(people);
    mocks.send.mockRejectedValueOnce(new Error('failed'));
    renderSheet();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Alice' }));
    const alice = screen.getByText('Alice').closest('li')!;
    const bob = screen.getByText('Bob').closest('li')!;
    expect(await within(alice).findByRole('alert')).toHaveTextContent('Please try again');
    expect(within(bob).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(alice).getByRole('button', { name: 'Connect with Alice' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
    fireEvent.click(within(alice).getByRole('button', { name: 'Connect with Alice' }));
    expect(await within(alice).findByRole('button', { name: 'Request sent to Alice' })).toBeDisabled();
    expect(within(alice).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retains Next when a saved request is verified on return', async () => {
    localStorage.setItem('inlight_tour:tour-user:connect_recipient', 'alice');
    mocks.receipt.mockResolvedValue(true);
    mocks.suggestions.mockResolvedValue(people);
    renderSheet();
    expect(await screen.findByRole('button', { name: 'Next' })).toBeEnabled();
    expect(await screen.findByRole('button', { name: 'Request sent to Alice' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Connect with Bob' })).toBeEnabled();
  });

  it('preserves sent rows and order across remounts, then rebuilds unsent slots', async () => {
    const carol = { user_id: 'carol', display_name: 'Carol', role: null, avatar_url: null };
    mocks.suggestions.mockResolvedValueOnce([...people, carol]);
    const first = renderSheet();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Bob' }));
    expect(await screen.findByRole('button', { name: 'Request sent to Bob' })).toBeDisabled();
    first.unmount();

    mocks.visible.mockResolvedValue([...people, carol]);
    const second = renderSheet();
    expect(await screen.findByRole('button', { name: 'Request sent to Bob' })).toBeDisabled();
    expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual([
      expect.stringContaining('Alice'), expect.stringContaining('Bob'), expect.stringContaining('Carol'),
    ]);
    expect(mocks.suggestions).toHaveBeenCalledOnce();
    second.unmount();

    markTourSuggestionsDirty('tour-user');
    mocks.suggestions.mockResolvedValueOnce([
      { user_id: 'dana', display_name: 'Dana', role: null, avatar_url: null },
      { user_id: 'erin', display_name: 'Erin', role: null, avatar_url: null },
    ]);
    renderSheet();
    expect(await screen.findByRole('button', { name: 'Request sent to Bob' })).toBeDisabled();
    expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual([
      expect.stringContaining('Dana'), expect.stringContaining('Bob'), expect.stringContaining('Erin'),
    ]);
    expect(mocks.suggestions).toHaveBeenCalledTimes(2);
  });
});

describe('ConnectSheet invite', () => {
  it('sends a platform invite and stays on Connect', async () => {
    mocks.invoke.mockResolvedValue({ data: { invite: { email: 'friend@example.invalid' } }, error: null });
    const { onNext, onBack } = renderSheet();
    fireEvent.click(await screen.findByRole('button', { name: 'Invite a friend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Invite a friend' });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'friend@example.invalid' } });
    fireEvent.change(within(dialog).getByLabelText('Note'), { target: { value: 'Join me' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('send-platform-invite', {
      body: { email: 'friend@example.invalid', note: 'Join me' },
    }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Invite a friend' })).not.toBeInTheDocument());
    expect(mocks.success).toHaveBeenCalledWith('Invite sent to friend@example.invalid');
    expect(screen.getByRole('dialog', { name: 'Connect with one person' })).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('keeps the invite form and Connect step open when sending fails', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('Delivery failed') });
    const { onNext } = renderSheet();
    fireEvent.click(await screen.findByRole('button', { name: 'Invite a friend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Invite a friend' });
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'friend@example.invalid' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Delivery failed'));
    expect(within(dialog).getByLabelText('Email')).toHaveValue('friend@example.invalid');
    expect(dialog).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();
  });

  it('reports an existing member without advancing', async () => {
    mocks.invoke.mockResolvedValue({ data: { alreadyMember: true, invite: { email: 'friend@example.invalid' } }, error: null });
    const { onNext } = renderSheet();
    fireEvent.click(await screen.findByRole('button', { name: 'Invite a friend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Invite a friend' });
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'friend@example.invalid' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('friend@example.invalid is already on Inlight!'));
    expect(onNext).not.toHaveBeenCalled();
  });
});
