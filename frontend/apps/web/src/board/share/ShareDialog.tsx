import {
  createShareLink,
  listShareLinks,
  revokeAllShareLinks,
  revokeShareLink,
  shareLinksQueryKey,
  type CreatedShareLink,
  type ShareLink,
  type ShareLinkStatus,
} from '@cat/api-client';
import { Button, Dialog, Field, Icons, Input, Select, Spinner, cn } from '@cat/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useApiClient } from '../../api/api-client-context';
import { describeSharingError } from './describe-sharing-error';
import { EXPIRY_CHOICES, expiresAtFor, type ExpiryChoice } from './expiry';

const STATUS_LABEL: Record<ShareLinkStatus, string> = {
  ACTIVE: 'Active',
  EXPIRED: 'Expired',
  REVOKED: 'Revoked',
};

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

function linkSummary(link: ShareLink): string {
  const parts = [`Created ${formatWhen(link.createdAt)}`];
  if (link.status === 'REVOKED' && link.revokedAt)
    parts.push(`revoked ${formatWhen(link.revokedAt)}`);
  else if (link.expiresAt) {
    parts.push(
      `${link.status === 'EXPIRED' ? 'expired' : 'expires'} ${formatWhen(link.expiresAt)}`,
    );
  } else parts.push('never expires');
  parts.push(
    link.lastAccessedAt ? `last opened ${formatWhen(link.lastAccessedAt)}` : 'not opened yet',
  );
  return parts.join(' · ');
}

/** The link just created: shown once, because the server never returns it again (sharing.md §2). */
function NewLink({ link }: { link: CreatedShareLink }) {
  const inputId = useId();
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  return (
    <div className="grid gap-2 rounded-md border border-border bg-surface-sunken p-3">
      <label htmlFor={inputId} className="text-sm font-semibold">
        Your new view link
      </label>
      <div className="flex gap-2">
        <Input
          id={inputId}
          readOnly
          value={link.url}
          onFocus={(e) => e.currentTarget.select()}
          className="font-mono text-xs"
        />
        <Button
          variant="secondary"
          icon={<Icons.Copy />}
          className="shrink-0 pointer-coarse:min-h-11"
          onClick={() => {
            navigator.clipboard.writeText(link.url).then(
              () => setCopied('yes'),
              () => setCopied('failed'),
            );
          }}
        >
          Copy link
        </Button>
      </div>
      <p role="status" className="text-xs text-text-muted">
        {copied === 'yes'
          ? 'Copied. '
          : copied === 'failed'
            ? 'This browser blocked copying: select the link and copy it yourself. '
            : ''}
        Copy it now: for safety it can’t be shown again. Anyone with the link can view this board,
        without signing in, until it expires or you revoke it.
      </p>
    </div>
  );
}

/**
 * Share dialog (A1-T7, sharing.md §9): create a view link with an optional expiry, copy it once,
 * and see and revoke the board's links. Only mounted while the server reports `features.sharing`.
 */
export function ShareDialog({
  boardId,
  boardTitle,
  open,
  onOpenChange,
}: {
  boardId: string;
  boardTitle: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [expiry, setExpiry] = useState<ExpiryChoice>('never');
  const [created, setCreated] = useState<CreatedShareLink | null>(null);
  const key = shareLinksQueryKey(boardId);

  const links = useQuery({
    queryKey: key,
    queryFn: () => listShareLinks(client, boardId),
    enabled: open,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: () => createShareLink(client, boardId, expiresAtFor(expiry)),
    onSuccess: (link) => {
      setCreated(link);
      void refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (linkId: string) => revokeShareLink(client, boardId, linkId),
    onSettled: () => void refresh(),
  });
  const revokeAll = useMutation({
    mutationFn: () => revokeAllShareLinks(client, boardId),
    onSuccess: () => setCreated(null),
    onSettled: () => void refresh(),
  });
  const failure = create.error ?? revoke.error ?? revokeAll.error;
  const active = links.data?.filter((l) => l.status === 'ACTIVE') ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCreated(null);
          create.reset();
          revoke.reset();
          revokeAll.reset();
        }
        onOpenChange(next);
      }}
      title="Share"
      description={boardTitle ? `View links for “${boardTitle}”` : 'View links for this board'}
    >
      <div className="grid gap-4 text-sm">
        <p className="text-text-muted">
          A view link opens a read-only copy of this board, without signing in. People with the link
          can also copy it into their own boards. They never see who you are.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Expiry" className="min-w-48 flex-1">
            {(p) => (
              <Select
                {...p}
                value={expiry}
                onValueChange={(v) => setExpiry(v as ExpiryChoice)}
                options={EXPIRY_CHOICES.map(({ value, label }) => ({ value, label }))}
              />
            )}
          </Field>
          <Button
            icon={<Icons.Link2 />}
            loading={create.isPending}
            className="pointer-coarse:min-h-11"
            onClick={() => {
              setCreated(null);
              create.mutate();
            }}
          >
            Create view link
          </Button>
        </div>
        {created && <NewLink link={created} />}
        {failure && (
          <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-text">
            {describeSharingError(failure)}
          </p>
        )}
        <section aria-labelledby="share-links-heading" className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 id="share-links-heading" className="font-sans text-sm font-semibold">
              Links to this board
            </h3>
            {active.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                loading={revokeAll.isPending}
                className="pointer-coarse:min-h-11"
                onClick={() => revokeAll.mutate()}
              >
                Revoke all
              </Button>
            )}
          </div>
          {links.isPending ? (
            <Spinner size="sm" label="Loading the links" />
          ) : links.isError ? (
            <div role="alert" className="grid justify-items-start gap-2">
              <p>{describeSharingError(links.error)}</p>
              <Button size="sm" variant="secondary" onClick={() => void links.refetch()}>
                Try again
              </Button>
            </div>
          ) : links.data.length === 0 ? (
            <p className="text-text-muted">No links yet. Nobody else can open this board.</p>
          ) : (
            <ul className="grid gap-1.5">
              {links.data.map((link) => (
                <li
                  key={link.id}
                  className="flex items-center gap-3 rounded-md border border-border px-3 py-2"
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span
                      className={cn(
                        'font-medium',
                        link.status === 'ACTIVE' ? 'text-success' : 'text-text-muted',
                      )}
                    >
                      {STATUS_LABEL[link.status]}
                    </span>
                    <span className="text-xs text-text-muted">{linkSummary(link)}</span>
                  </span>
                  {link.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={revoke.isPending && revoke.variables === link.id}
                      aria-label={`Revoke the link created ${formatWhen(link.createdAt)}`}
                      className="shrink-0 pointer-coarse:min-h-11"
                      onClick={() => revoke.mutate(link.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
}
