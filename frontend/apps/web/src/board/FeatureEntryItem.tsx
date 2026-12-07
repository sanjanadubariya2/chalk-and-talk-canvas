import { Button, Icons, cn } from '@cat/ui';
import { createElement } from 'react';
import { GROUP_INFO, type CatalogueEntry } from '../catalogue/catalogue';
import { entryIcon } from '../catalogue/icons';
import { NEW_TAB_LABEL, STATUS_LABEL, opensInNewTab } from '../catalogue/query';
import { useCanvasTool } from './board-runtime';
import { coarseTarget } from './explain-unavailable';
import { toolOfAction } from './use-run-entry';

const STATUS_CLASS: Record<CatalogueEntry['status'], string> = {
  available: 'bg-success-subtle text-success',
  'not-available': 'bg-warning-subtle text-warning',
  deferred: 'bg-surface-sunken text-text-muted',
};

/** The status as text in a badge: never colour alone. */
export function StatusBadge({ status }: { status: CatalogueEntry['status'] }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold',
        STATUS_CLASS[status],
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

/**
 * One catalogue entry: name, what it does, its status and, when it is not available, why. An
 * available entry offers its action; others offer nothing to press.
 */
export function FeatureEntryItem({
  entry,
  showGroup = false,
  onRun,
}: {
  entry: CatalogueEntry;
  showGroup?: boolean;
  onRun?: (entry: CatalogueEntry) => void;
}) {
  return (
    <li className="flex gap-3 rounded-lg border border-border bg-surface p-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-sunken text-text-muted [&_svg]:size-[calc(var(--cat-icon)*0.9)]">
        {createElement(entryIcon(entry), { 'aria-hidden': true })}
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-text">{entry.label}</span>
          <StatusBadge status={entry.status} />
          {opensInNewTab(entry) && (
            <span className="inline-flex items-center gap-1 text-xs text-text-muted">
              <Icons.ExternalLink aria-hidden className="size-3.5" />
              {NEW_TAB_LABEL}
            </span>
          )}
        </div>
        {showGroup && (
          <span className="text-xs text-text-subtle">{GROUP_INFO[entry.group].label}</span>
        )}
        <p className="text-xs text-text-muted">{entry.description}</p>
        {entry.status === 'available' ? (
          onRun && <RunButton entry={entry} onRun={onRun} />
        ) : (
          <p className="text-xs text-text">{entry.reason}</p>
        )}
      </div>
    </li>
  );
}

/**
 * "Use" for a canvas tool (pressed while it is the active tool), "Start" for replay, "Open" for
 * anything else.
 */
function RunButton({
  entry,
  onRun,
}: {
  entry: CatalogueEntry;
  onRun: (entry: CatalogueEntry) => void;
}) {
  const active = useCanvasTool((s) => s.tool);
  const tool = toolOfAction(entry.action);
  const verb = tool
    ? 'Use'
    : entry.action === 'undo'
      ? 'Undo'
      : entry.action === 'start-replay'
        ? 'Start'
        : 'Open';
  return (
    <Button
      size="sm"
      variant="secondary"
      aria-label={entry.action === 'undo' ? 'Undo the last change' : `${verb} ${entry.label}`}
      {...(tool ? { 'aria-pressed': active === tool } : {})}
      className={cn('justify-self-start aria-pressed:bg-primary-subtle', coarseTarget)}
      onClick={() => onRun(entry)}
    >
      {tool && active === tool ? 'In use' : verb}
    </Button>
  );
}
