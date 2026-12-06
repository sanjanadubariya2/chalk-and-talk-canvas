import { Icons, Input, Select } from '@cat/ui';
import { useState } from 'react';
import {
  CATALOGUE,
  CATALOGUE_GROUPS,
  GROUP_INFO,
  type CatalogueGroupId,
} from '../catalogue/catalogue';
import { countByStatus, searchCatalogue } from '../catalogue/query';
import { FeatureEntryItem } from './FeatureEntryItem';
import { useRunEntry } from './use-run-entry';

type GroupFilter = 'all' | CatalogueGroupId;

const FILTER_OPTIONS = [
  { value: 'all', label: 'All groups' },
  ...CATALOGUE_GROUPS.map((g) => ({ value: g, label: GROUP_INFO[g].label })),
];

const COUNTS = countByStatus(CATALOGUE);

/**
 * The sidebar Toolbox: a working search over the whole feature catalogue, filtered by group,
 * with each feature's status and, when it is not available, the reason.
 */
export function ToolboxSearch() {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GroupFilter>('all');
  const run = useRunEntry();
  const results = searchCatalogue(query, group === 'all' ? {} : { groups: [group] });
  return (
    <div className="grid gap-3 p-4">
      <p className="text-xs text-text-muted">
        {CATALOGUE.length} features: {COUNTS.available} available, {COUNTS['not-available']} not
        available yet and {COUNTS.deferred} deferred.
      </p>
      <div className="relative">
        <Icons.Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
        />
        <Input
          type="search"
          aria-label="Search the Toolbox"
          placeholder="Search: protractor, cursive, split screen…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9 pointer-coarse:min-h-11"
        />
      </div>
      <Select
        aria-label="Group"
        value={group}
        onValueChange={(v) => setGroup(v as GroupFilter)}
        options={FILTER_OPTIONS}
        className="pointer-coarse:min-h-11"
      />
      <p role="status" className="text-xs text-text-muted">
        {results.length === 0
          ? 'No features match.'
          : `${results.length} ${results.length === 1 ? 'feature' : 'features'}`}
      </p>
      <ul aria-label="Features" className="grid gap-2">
        {results.map((e) => (
          <FeatureEntryItem key={e.id} entry={e} showGroup onRun={run} />
        ))}
      </ul>
    </div>
  );
}
