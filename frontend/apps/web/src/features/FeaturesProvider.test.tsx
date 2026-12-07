import { createQueryClient } from '@cat/api-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { capabilitiesClient, withFeatures, type CapabilitiesScript } from '../test/render-app';
import { useFeatures } from './features';
import { FeaturesProvider } from './FeaturesProvider';

function Probe() {
  const { flags, status, error, retry } = useFeatures();
  return (
    <div>
      <output aria-label="status">{status}</output>
      <output aria-label="flags">{JSON.stringify(flags)}</output>
      <output aria-label="error">{error ? (error as Error).name : 'none'}</output>
      <button type="button" onClick={retry}>
        retry
      </button>
    </div>
  );
}

function setup(...script: CapabilitiesScript[]) {
  const queryClient = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <FeaturesProvider
        client={capabilitiesClient(...script)}
        clientFlags={{ speech: false, teachingTools: true }}
      >
        <Probe />
      </FeaturesProvider>
    </QueryClientProvider>,
  );
}

const flags = () =>
  JSON.parse(screen.getByLabelText('flags').textContent ?? '{}') as Record<string, boolean>;
const allOff = {
  sharing: false,
  speech: false,
  ai: false,
  teachingTools: false,
  curriculum: false,
  pdfImport: false,
};

describe('FeaturesProvider', () => {
  it('treats every feature as off while capabilities load', () => {
    setup('pending');
    expect(screen.getByLabelText('status')).toHaveTextContent('loading');
    expect(flags()).toEqual(allOff);
  });

  it('exposes server and client flags once capabilities load', async () => {
    setup(withFeatures({ ai: true, sharing: false }));
    await waitFor(() => expect(screen.getByLabelText('status')).toHaveTextContent('ready'));
    expect(flags()).toEqual({ ...allOff, ai: true, teachingTools: true });
  });

  it('on failure keeps every flag off, including client flags, and exposes the error', async () => {
    setup('network-error');
    await waitFor(() => expect(screen.getByLabelText('status')).toHaveTextContent('error'));
    expect(flags()).toEqual(allOff);
    expect(screen.getByLabelText('error')).toHaveTextContent('ApiError');
  });

  it('treats a malformed capabilities document as a failure', async () => {
    setup({ features: 'all' } as never);
    await waitFor(() => expect(screen.getByLabelText('status')).toHaveTextContent('error'));
    expect(flags()).toEqual(allOff);
  });

  it('recovers through retry', async () => {
    setup({ status: 500 }, withFeatures({ sharing: true }));
    await waitFor(() => expect(screen.getByLabelText('status')).toHaveTextContent('error'));
    await userEvent.click(screen.getByRole('button', { name: 'retry' }));
    await waitFor(() => expect(screen.getByLabelText('status')).toHaveTextContent('ready'));
    expect(flags().sharing).toBe(true);
  });
});
