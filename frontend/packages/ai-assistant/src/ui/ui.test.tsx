import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AiAssistantClient } from '../client/types';
import { createDemoAiClient } from '../test-support/demo/demo-client';
import type { ProposalCanvasPort } from '../proposal/proposal-review';
import type { AiStreamItem } from '../sse/stream-decoder';
import { BOARD_ID, PAGE_ID, TEXT_ID, baseDocument, fixtureJson } from '../test-support/fixtures';
import { AssistantPanel, type AssistantContext } from './AssistantPanel';
import { SafeMarkdown } from './SafeMarkdown';

describe('SafeMarkdown', () => {
  it('renders raw HTML as text and never creates script or event-handler elements', () => {
    const { container } = render(
      <SafeMarkdown source={'<script>alert(1)</script> <img src=x onerror="alert(2)"> **bold**'} />,
    );
    expect(container.querySelector('script, img, [onerror]')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
    expect(container.querySelector('strong')?.textContent).toBe('bold');
  });

  it('drops javascript:, data: and relative links but keeps https links with their host', () => {
    const { container } = render(
      <SafeMarkdown
        source={
          '[a](javascript:alert(1)) [b](data:text/html,x) [c](/relative) [d](https://example.org/x)'
        }
      />,
    );
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('https://example.org/x');
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(container.textContent).toContain('(example.org)');
  });

  it('never loads images', () => {
    const { container } = render(
      <SafeMarkdown source={'![secret](https://evil.example/track.png)'} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('[image: secret]');
  });

  it('renders headings, lists, code and GFM tables', () => {
    const { container } = render(
      <SafeMarkdown
        source={
          '# Notes\n\n- one\n- two\n\n1. first\n\n```\ncode <b>\n```\n\n| Fraction | Decimal |\n|---|---|\n| 1/2 | 0.5 |'
        }
      />,
    );
    expect(container.querySelector('h3')?.textContent).toBe('Notes');
    expect(container.querySelectorAll('ul li')).toHaveLength(2);
    expect(container.querySelector('pre code')?.textContent).toBe('code <b>');
    expect(screen.getByRole('columnheader', { name: 'Fraction' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '0.5' })).toBeInTheDocument();
  });
});

const context: AssistantContext = {
  boardId: BOARD_ID,
  boardTitle: 'Fractions',
  pageId: PAGE_ID,
  pageLabel: 'Page 1 of 2',
  selectedElementIds: [TEXT_ID],
  lessonId: null,
  lessonTitle: null,
};

function liveClient(
  stream: (signal: AbortSignal) => AsyncIterable<AiStreamItem>,
): AiAssistantClient {
  return {
    mode: 'live',
    createConversation: async () => fixtureJson('create-conversation.response') as never,
    listConversations: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(async () => undefined),
    sendMessage: (_c, _r, o) => stream(o.signal ?? new AbortController().signal),
  };
}

const MSG = '0193a0c0-5a00-7c00-8a00-000000000011';
const noEvents = async function* (): AsyncGenerator<AiStreamItem> {
  // A stream that ends without events.
};
const delta = (text: string, blockIndex = 0): AiStreamItem => ({
  kind: 'delta',
  messageId: MSG,
  blockIndex,
  text,
});

describe('AssistantPanel', () => {
  it('disabled: says AI is not configured and offers no composer', () => {
    render(<AssistantPanel client={liveClient(noEvents)} aiEnabled={false} context={context} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'AI assistant is not configured on this server.',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('disabled when there is no client at all', () => {
    render(<AssistantPanel client={null} aiEnabled context={context} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'AI assistant is not configured on this server.',
    );
  });

  it('empty: shows quick actions, the context chip and the composer', () => {
    render(<AssistantPanel client={liveClient(noEvents)} aiEnabled context={context} />);
    expect(screen.getByRole('group', { name: 'Quick actions' })).toBeInTheDocument();
    for (const label of [
      'Explain',
      'Summarise',
      'Lesson notes',
      'Worksheet',
      'Questions',
      'Mind map',
      'Table',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    const chips = screen.getByRole('group', { name: 'Sent with your message' });
    expect(chips).toHaveTextContent('Board “Fractions”');
    expect(chips).toHaveTextContent('Page 1 of 2');
    expect(screen.getByRole('button', { name: '1 selected item' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Message to the assistant')).toBeInTheDocument();
    expect(screen.queryByRole('note')).toBeNull(); // no demo banner in live mode
  });

  it('shows a question count only for worksheets and practice questions', () => {
    render(<AssistantPanel client={liveClient(noEvents)} aiEnabled context={context} />);
    expect(screen.queryByLabelText('Number of questions')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Worksheet' }));
    expect(screen.getByRole('button', { name: 'Worksheet' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Number of questions')).toHaveValue(10);
  });

  it('streaming then cancelled: Stop aborts the request and keeps the partial answer', async () => {
    let signal: AbortSignal | undefined;
    render(
      <AssistantPanel
        client={liveClient(async function* (s) {
          signal = s;
          yield delta('Half an ');
          await new Promise(() => undefined);
        })}
        aiEnabled
        context={context}
      />,
    );
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Explain fractions' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Writing the answer…');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(signal?.aborted).toBe(true);
    expect(screen.getAllByText('Stopped').length).toBeGreaterThan(0);
    expect(screen.getByText('Half an')).toBeInTheDocument();
  });

  it('error: shows the fixed message and a retry for retryable errors', async () => {
    render(
      <AssistantPanel
        client={liveClient(async function* () {
          yield {
            kind: 'error',
            event: fixtureJson('event.error') as never,
            failure: {
              source: 'stream',
              code: 'AI_PROVIDER_UNAVAILABLE',
              userMessage:
                'The AI service is not responding right now. Please try again in a minute.',
              retryable: true,
              requestId: 'r',
              usage: null,
            },
          };
        })}
        aiEnabled
        context={context}
      />,
    );
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The AI service is not responding right now.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows a composer error for invalid input without sending', async () => {
    const stream = vi.fn();
    render(
      <AssistantPanel
        client={liveClient(stream)}
        aiEnabled
        context={{ ...context, boardId: 'not-a-uuid' }}
      />,
    );
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Open a board to use the assistant.',
    );
    expect(stream).not.toHaveBeenCalled();
  });

  it('demo: never enables the panel when features.ai is false (CR-A6-2(b))', () => {
    render(
      <AssistantPanel
        client={createDemoAiClient({ chunkDelayMs: 0 })}
        aiEnabled={false}
        context={context}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'AI assistant is not configured on this server.',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText(/Demo mode/)).toBeNull();
  });

  it('demo (tests and dev gallery only): labels the panel and replies, and previews a proposal without a canvas port', async () => {
    render(
      <AssistantPanel
        client={createDemoAiClient({ chunkDelayMs: 0 })}
        aiEnabled
        context={context}
      />,
    );
    expect(screen.getByText(/Demo mode: replies are fixed recordings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText(/Suggested for the board: Table: fractions and decimals/),
    ).toBeInTheDocument();
    expect(screen.getByText('Demo recording, not AI')).toBeInTheDocument();
    expect(
      screen.getByText(/Placing suggestions on the board is not available yet/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Place on board' })).toBeNull();
  });

  it('done with a canvas port: preview first, then place only the accepted operations', async () => {
    const doc = baseDocument();
    const port: ProposalCanvasPort = {
      boardId: BOARD_ID,
      getSnapshot: () => ({ document: doc, revision: 0 }),
      showPreview: vi.fn(() => vi.fn()),
      apply: vi.fn(async () => undefined),
    };
    render(
      <AssistantPanel
        client={createDemoAiClient({ chunkDelayMs: 0 })}
        aiEnabled
        context={context}
        canvasPort={port}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mind map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('button', { name: 'Place on board' });
    expect(port.apply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Preview on board' }));
    expect(port.showPreview).toHaveBeenCalledTimes(1);

    const [firstLine] = screen.getAllByRole('checkbox', { name: 'Add line' });
    if (!firstLine) throw new Error('expected line operations');
    fireEvent.click(firstLine); // partial accept: untick one of the two connector lines
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Place on board' }));
    });
    await waitFor(() => expect(port.apply).toHaveBeenCalledTimes(1));
    const plan = vi.mocked(port.apply).mock.calls[0]?.[0];
    expect(plan?.operations).toHaveLength(4);
    expect(screen.getByText('Placed on the board. Use Undo to remove it.')).toBeInTheDocument();
  });

  it.each([
    {
      name: 'with no proposal',
      proposal: false,
      rejected: 1,
      note: 'The board suggestion couldn’t be used, so this answer is text only.',
    },
    {
      name: 'next to a valid proposal',
      proposal: true,
      rejected: 2,
      note: 'Another board suggestion couldn’t be used, so it isn’t shown.',
    },
  ])(
    'tells the teacher when the server discarded a board suggestion ($name; contract §9.10)',
    async ({ proposal, rejected, note }) => {
      const done = fixtureJson('event.done') as { proposalsRejected: number };
      render(
        <AssistantPanel
          client={liveClient(async function* () {
            yield delta('Here are the steps as text.');
            if (proposal) {
              yield {
                kind: 'proposal',
                messageId: MSG,
                blockIndex: 1,
                proposal: fixtureJson('proposal.worked-example') as never,
              };
            }
            yield { kind: 'done', event: { ...done, proposalsRejected: rejected } as never };
          })}
          aiEnabled
          context={context}
        />,
      );
      fireEvent.change(screen.getByLabelText('Message to the assistant'), {
        target: { value: 'Hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByText(note)).toHaveAttribute('role', 'note');
    },
  );

  it('adds no note when nothing was discarded, or only this client rejected a suggestion', async () => {
    render(
      <AssistantPanel
        client={liveClient(async function* () {
          yield delta('Text.');
          yield {
            kind: 'proposal-rejected',
            messageId: MSG,
            blockIndex: 1,
            failure: {
              source: 'client',
              code: 'PROPOSAL_INVALID',
              userMessage: 'This suggestion could not be applied safely, so it was hidden.',
              retryable: false,
            },
            issues: [],
          } as never;
          yield { kind: 'done', event: fixtureJson('event.done') as never };
        })}
        aiEnabled
        context={context}
      />,
    );
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText('This suggestion could not be applied safely, so it was hidden.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument());
    expect(screen.queryByText(/board suggestion couldn’t be used/)).toBeNull();
  });

  it('deletes the conversation only after an inline confirmation (CC-4)', async () => {
    const client = liveClient(async function* () {
      yield delta('Hi');
      yield { kind: 'done', event: fixtureJson('event.done') as never };
    });
    render(<AssistantPanel client={client} aiEnabled context={context} />);
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete conversation…' }));
    expect(client.deleteConversation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete conversation…' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete conversation' }));
    });
    expect(client.deleteConversation).toHaveBeenCalledWith('0193a0c0-5a00-7c00-8a00-000000000001');
    expect(screen.queryByRole('button', { name: /Delete conversation/ })).toBeNull();
    expect(screen.getByRole('list', { name: 'Conversation' })).toBeEmptyDOMElement();
    expect(screen.getByRole('status')).toHaveTextContent('Conversation deleted.');
  });
});

describe('privacy controls', () => {
  function spyClient() {
    const sendMessage = vi.fn(async function* (): AsyncGenerator<AiStreamItem> {
      yield delta('Hi');
      yield { kind: 'done', event: fixtureJson('event.done') as never };
    });
    const createConversation = vi.fn(
      async () => fixtureJson('create-conversation.response') as never,
    );
    const client: AiAssistantClient = {
      mode: 'live',
      createConversation,
      listConversations: vi.fn(),
      getConversation: vi.fn(),
      deleteConversation: vi.fn(async () => undefined),
      sendMessage,
    };
    return { client, sendMessage, createConversation };
  }
  const withLesson: AssistantContext = {
    ...context,
    lessonId: '0193a0c0-5a00-7c00-8a00-0000000000aa',
    lessonTitle: 'Equivalent fractions',
  };

  it('sends nothing before the teacher presses Send', async () => {
    const { client, sendMessage, createConversation } = spyClient();
    const flushPendingSave = vi.fn(async () => undefined);
    render(
      <AssistantPanel
        client={client}
        aiEnabled
        context={withLesson}
        flushPendingSave={flushPendingSave}
      />,
    );
    // Everything short of sending: quick actions, chips, typing, the disclosure.
    fireEvent.click(screen.getByRole('button', { name: 'Worked example' }));
    fireEvent.click(screen.getByRole('button', { name: '1 selected item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lesson “Equivalent fractions”' }));
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Show 3/4 + 1/8' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'What exactly is sent?' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(createConversation).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(flushPendingSave).not.toHaveBeenCalled();
    expect(client.listConversations).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
    expect(createConversation).toHaveBeenCalledTimes(1);
  });

  it('shows exactly what is sent for the current intent and chips, and what never is', () => {
    const { client } = spyClient();
    render(<AssistantPanel client={client} aiEnabled context={withLesson} />);
    const toggle = screen.getByRole('button', { name: 'What exactly is sent?' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByRole('region', { name: 'What is sent with this message' });
    expect(region).toHaveTextContent('Board “Fractions”, Page 1 of 2');
    expect(region).toHaveTextContent('1 selected item.');
    expect(region).toHaveTextContent('The rest of this page.');
    expect(region).toHaveTextContent('Lesson “Equivalent fractions”.');
    expect(region).toHaveTextContent('Never sent');
    expect(region).toHaveTextContent('File names, image pixels and the text inside imported PDFs');
    expect(region).not.toHaveTextContent('Earlier messages'); // no conversation yet

    // Not singling out the selection: the panel says its items still go with the page.
    fireEvent.click(screen.getByRole('button', { name: '1 selected item' }));
    expect(
      screen.getByRole('button', { name: '1 selected item, not singled out' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(region).toHaveTextContent('Everything on this page.');
    expect(region).toHaveTextContent('the selected items are still on this page');

    // Leaving out the lesson removes it from the list.
    fireEvent.click(screen.getByRole('button', { name: 'Lesson “Equivalent fractions”' }));
    expect(region).not.toHaveTextContent('Lesson “Equivalent fractions”');

    // Lesson notes send every page's text instead.
    fireEvent.click(screen.getByRole('button', { name: 'Lesson notes' }));
    expect(region).toHaveTextContent('The text of every page.');
    expect(region).not.toHaveTextContent('Other page titles');
  });

  it('lists earlier messages once a conversation is open', async () => {
    const { client } = spyClient();
    render(<AssistantPanel client={client} aiEnabled context={context} />);
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await screen.findByRole('button', { name: 'Delete conversation…' });
    fireEvent.click(screen.getByRole('button', { name: 'What exactly is sent?' }));
    expect(
      screen.getByRole('region', { name: 'What is sent with this message' }),
    ).toHaveTextContent('Earlier messages in this conversation.');
  });

  it('says when nothing is sent and that the provider may keep its own copy', async () => {
    const { client } = spyClient();
    render(<AssistantPanel client={client} aiEnabled context={context} />);
    expect(screen.getByText(/Nothing is sent until you press Send/u)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Message to the assistant'), {
      target: { value: 'Hi' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete conversation…' }));
    expect(
      screen.getByText(/The AI service may keep its own copy for a limited time/u),
    ).toBeInTheDocument();
  });
});
