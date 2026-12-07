import { isSidebarTabId } from '@cat/contracts';
import { axeViolations } from '@cat/ui/testing';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { AiAssistantClient } from '../client/types';
import { copilotSidebarContribution } from '../copilot-contribution';
import { AiClientError } from '../protocol/errors';
import type { AiConversationPage, PostAiMessageRequest } from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';
import { BOARD_ID, PAGE_ID, TEXT_ID, fixtureJson } from '../test-support/fixtures';
import type { AssistantContext } from './AssistantPanel';
import { AssistantPanel } from './AssistantPanel';
import { CopilotTab } from './CopilotTab';
import { CopilotHostContext, type CopilotHost } from './copilot-host';

const LESSON_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e20';
const OTHER_CONVERSATION_ID = '0193a0c0-5a00-7c00-8a00-000000000002';
const MSG = '0193a0c0-5a00-7c00-8a00-000000000011';

const context: AssistantContext = {
  boardId: BOARD_ID,
  boardTitle: 'Fractions',
  pageId: PAGE_ID,
  pageLabel: 'Page 1 of 2',
  selectedElementIds: [TEXT_ID],
  lessonId: LESSON_ID,
  lessonTitle: 'Equivalent fractions',
};

function page(...titles: string[]): AiConversationPage {
  return {
    items: titles.map((title, i) => ({
      id: i === 0 ? OTHER_CONVERSATION_ID : `0193a0c0-5a00-7c00-8a00-00000000010${i}`,
      title,
      boardId: BOARD_ID,
      lessonId: null,
      messageCount: 2,
      createdAt: '2026-12-01T09:00:00Z',
      updatedAt: '2026-12-01T09:05:00Z',
    })),
    page: 0,
    size: 20,
    totalItems: titles.length,
  };
}

const noEvents = async function* (): AsyncGenerator<AiStreamItem> {
  // A stream that ends without events.
};

/** TEST FIXTURE: a fake client. It is not AI and never ships. */
function fakeClient(
  overrides: Partial<AiAssistantClient> = {},
  stream: (request: PostAiMessageRequest) => AsyncIterable<AiStreamItem> = noEvents,
): AiAssistantClient {
  return {
    mode: 'live',
    createConversation: async () => fixtureJson('create-conversation.response') as never,
    listConversations: vi.fn(async () => page()),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(async () => undefined),
    sendMessage: (_c, request) => stream(request),
    ...overrides,
  };
}

function renderTab(host: CopilotHost | null, ui: ReactNode = <CopilotTab />) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      {host ? <CopilotHostContext value={host}>{ui}</CopilotHostContext> : ui}
    </QueryClientProvider>,
  );
}

const ready = { status: 'ready', aiEnabled: true } as const;
const off = { status: 'ready', aiEnabled: false } as const;

describe('copilotSidebarContribution', () => {
  it('fills the existing Copilot tab of the right sidebar with no feature flag (ADR-023)', () => {
    expect(copilotSidebarContribution.slot).toBe('board.sidebar.right');
    expect(copilotSidebarContribution.tab.id).toBe('copilot');
    expect(isSidebarTabId(copilotSidebarContribution.tab.id)).toBe(true);
    expect(copilotSidebarContribution.tab.label).toBe('Copilot');
    expect(copilotSidebarContribution.featureFlag).toBeUndefined();
    expect(copilotSidebarContribution.component).toBe(CopilotTab);
  });
});

describe('CopilotTab states', () => {
  it('without a host: says it is not connected yet and offers nothing', () => {
    renderTab(null);
    expect(screen.getByText('Not available yet')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('while capabilities load: shows a labelled spinner', () => {
    renderTab({ capabilities: { status: 'loading', aiEnabled: false }, client: null, context });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking whether the Copilot is available',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('when capabilities fail: the Copilot is off and says so', () => {
    renderTab({
      capabilities: { status: 'error', aiEnabled: true },
      client: fakeClient(),
      context,
    });
    expect(screen.getByText('The Copilot couldn’t be checked')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('features.ai false: the honest not-configured state, no composer, no request sent', () => {
    const client = fakeClient();
    renderTab({ capabilities: off, client, context });
    expect(screen.getByText('The Copilot isn’t available')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'AI assistant is not configured on this server.',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Quick actions' })).toBeNull();
    expect(client.listConversations).not.toHaveBeenCalled(); // the history stays closed
  });

  it('features.ai false with no client: still not configured, and no history', () => {
    renderTab({ capabilities: off, client: null, context });
    expect(screen.getByText('The Copilot isn’t available')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Past conversations/ })).toBeNull();
  });

  it('features.ai true without an open board: asks for a board', () => {
    renderTab({ capabilities: ready, client: fakeClient(), context: null });
    expect(screen.getByText('Open a board to use the Copilot')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('features.ai true: the panel with composer, quick actions and context chips', () => {
    renderTab({ capabilities: ready, client: fakeClient(), context });
    expect(screen.getByLabelText('Message to the assistant')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Quick actions' })).toBeInTheDocument();
    const chips = screen.getByRole('group', { name: 'Sent with your message' });
    expect(chips).toHaveTextContent('Board “Fractions”');
    expect(chips).toHaveTextContent('Page 1 of 2');
    expect(
      within(chips).getByRole('button', { name: 'Lesson “Equivalent fractions”' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('context chips', () => {
  it('sends exactly what the chips show: leaving out the selection and the lesson', async () => {
    const sent: PostAiMessageRequest[] = [];
    const client = fakeClient({}, (request) => {
      sent.push(request);
      return noEvents();
    });
    renderTab({ capabilities: ready, client, context });
    fireEvent.click(screen.getByRole('button', { name: '1 selected item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lesson “Equivalent fractions”' }));
    expect(
      screen.getByRole('button', { name: '1 selected item, not singled out' }),
    ).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Explain this page' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.context).toEqual({
      boardId: BOARD_ID,
      pageId: PAGE_ID,
      selectedElementIds: [],
      lessonId: null,
    });
  });

  it('sends the selection and lesson by default', async () => {
    const sent: PostAiMessageRequest[] = [];
    const client = fakeClient({}, (request) => {
      sent.push(request);
      return noEvents();
    });
    renderTab({ capabilities: ready, client, context });
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Explain' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.context.selectedElementIds).toEqual([TEXT_ID]);
    expect(sent[0]?.context.lessonId).toBe(LESSON_ID);
  });
});

describe('untrusted AI text in the thread', () => {
  it('neutralises <script>, event handlers and javascript: links in streamed Markdown', async () => {
    const client = fakeClient({}, async function* () {
      yield {
        kind: 'delta',
        messageId: MSG,
        blockIndex: 0,
        text: '<script>window.hacked=1</script> <img src=x onerror="alert(1)"> [click](javascript:alert(2)) [ok](https://example.org)',
      };
      yield { kind: 'done', event: fixtureJson('event.done') as never };
    });
    const { container } = renderTab({ capabilities: ready, client, context });
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    const answer = await screen.findByRole('article', { name: 'Assistant answer' });
    expect(container.querySelector('script, img, [onerror]')).toBeNull();
    expect(answer).toHaveTextContent('<script>window.hacked=1</script>');
    const links = within(answer).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.org/');
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
  });
});

describe('past conversations (CR-A6-6)', () => {
  it('lists and deletes stored conversations while AI is off, after an inline confirmation', async () => {
    const listConversations = vi
      .fn<AiAssistantClient['listConversations']>()
      .mockResolvedValueOnce(page('Fractions recap'))
      .mockResolvedValue(page());
    const client = fakeClient({ listConversations });
    renderTab({ capabilities: off, client, context });

    fireEvent.click(screen.getByRole('button', { name: 'Past conversations on this board' }));
    const list = await screen.findByRole('list', { name: 'Past conversations on this board' });
    expect(within(list).getByText('Fractions recap')).toBeInTheDocument();
    expect(listConversations).toHaveBeenCalledWith(
      { boardId: BOARD_ID, page: 0, size: 20 },
      expect.objectContaining({ signal: expect.any(AbortSignal) as AbortSignal }),
    );

    fireEvent.click(within(list).getByRole('button', { name: 'Delete…' }));
    expect(client.deleteConversation).not.toHaveBeenCalled();
    fireEvent.click(within(list).getByRole('button', { name: 'Keep it' }));
    fireEvent.click(within(list).getByRole('button', { name: 'Delete…' }));
    await act(async () => {
      fireEvent.click(within(list).getByRole('button', { name: 'Delete conversation' }));
    });
    expect(client.deleteConversation).toHaveBeenCalledWith(OTHER_CONVERSATION_ID);
    expect(await screen.findByText('No past conversations on this board.')).toBeInTheDocument();
  });

  it('shows a fixed message when the list fails, never server text', async () => {
    const client = fakeClient({
      listConversations: vi.fn(async () => {
        throw new Error('stack trace from the server');
      }),
    });
    renderTab({ capabilities: off, client, context });
    fireEvent.click(screen.getByRole('button', { name: 'Past conversations on this board' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your past conversations could not be loaded.');
    expect(alert).not.toHaveTextContent('stack trace');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows the contract message when a delete is refused', async () => {
    const client = fakeClient({
      listConversations: vi.fn(async () => page('Busy one')),
      deleteConversation: vi.fn(async () => {
        throw new AiClientError({
          source: 'http',
          status: 409,
          code: 'STREAM_IN_PROGRESS',
          userMessage: 'This conversation is still answering. Stop it first, then delete it.',
          retryable: false,
          fieldErrors: [],
        });
      }),
    });
    renderTab({ capabilities: off, client, context });
    fireEvent.click(screen.getByRole('button', { name: 'Past conversations on this board' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete conversation' }));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This conversation is still answering.',
    );
  });

  it('refreshes the list when a turn ends in the panel', async () => {
    const listConversations = vi.fn(async () => page());
    const client = fakeClient({ listConversations }, async function* () {
      yield { kind: 'delta', messageId: MSG, blockIndex: 0, text: 'Hello' };
      yield { kind: 'done', event: fixtureJson('event.done') as never };
    });
    renderTab({ capabilities: ready, client, context });
    fireEvent.click(screen.getByRole('button', { name: 'Past conversations on this board' }));
    await screen.findByText('No past conversations on this board.');
    expect(listConversations).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await waitFor(() => expect(listConversations).toHaveBeenCalledTimes(2));
  });
});

describe('AssistantPanel without a host', () => {
  it('Enter sends and Shift+Enter does not', async () => {
    const sent: PostAiMessageRequest[] = [];
    render(
      <AssistantPanel
        client={fakeClient({}, (request) => {
          sent.push(request);
          return noEvents();
        })}
        aiEnabled
        context={context}
      />,
    );
    const box = screen.getByLabelText('Message to the assistant');
    fireEvent.change(box, { target: { value: 'Hi' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(sent).toHaveLength(0);
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' });
    });
    await waitFor(() => expect(sent).toHaveLength(1));
  });
});

describe('accessibility (axe, WCAG 2.2 A and AA without contrast)', () => {
  it('has no violations in the not-configured state with the history open', async () => {
    renderTab({
      capabilities: off,
      client: fakeClient({ listConversations: vi.fn(async () => page('Fractions recap')) }),
      context,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Past conversations on this board' }));
    await screen.findByText('Fractions recap');
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it('has no violations in the ready panel after an answer', async () => {
    const client = fakeClient({}, async function* () {
      yield { kind: 'delta', messageId: MSG, blockIndex: 0, text: '**Half** is 1/2.' };
      yield { kind: 'done', event: fixtureJson('event.done') as never };
    });
    renderTab({ capabilities: ready, client, context });
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await screen.findByRole('article', { name: 'Assistant answer' });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
