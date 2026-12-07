/**
 * The right sidebar's Library tab (`board.sidebar.right`, tab `library`; module-boundaries §3.2,
 * ADR-023). It is in the prototype's order: notebook search, then the teacher's courses, units and
 * lessons, then the PDF reader. Content is only what the teacher created or uploaded. There is no
 * external catalogue and no sample content (MPD §4.5, CR-A5-1).
 */
import { EmptyState, Icons } from '@cat/ui';
import type { ReactNode } from 'react';
import { LibraryCourses } from './LibraryCourses';
import { PdfReaderPanel } from './PdfReaderPanel';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2" aria-label={title}>
      <h2 className="text-sm font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}

/**
 * "Search notebooks while teaching" needs a server search over the teacher's curriculum, which
 * API §7 does not have yet (MPD §4.6, category 3; proposal CR-A5-12). Until it exists, this says
 * so and sends nothing.
 */
export function NotebookSearch() {
  return (
    <EmptyState
      tone="unavailable"
      icon={<Icons.Search />}
      title="Not available yet"
      description="Searching your courses, lessons and documents from the board needs a server search that is not available yet. Browse your courses below instead."
    />
  );
}

export function LibraryTab() {
  return (
    <div className="grid gap-5 p-4">
      <Section title="Search notebooks">
        <NotebookSearch />
      </Section>
      <Section title="Courses">
        <LibraryCourses />
      </Section>
      <Section title="PDF reader">
        <PdfReaderPanel />
      </Section>
    </div>
  );
}
