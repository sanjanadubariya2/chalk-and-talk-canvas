import { Icons } from '@cat/ui';
import type { ReactNode } from 'react';
import { useAppT } from '../i18n/use-app-t';

/** Centred card for the sign-in and registration pages. Works from 360 px phones upwards. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const t = useAppT();
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4 py-8 text-text">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2 font-heading text-lg font-bold">
          <Icons.Presentation aria-hidden className="size-icon text-primary" />
          {t('app.name')}
        </div>
        <section
          aria-labelledby="auth-title"
          className="rounded-xl border border-border bg-surface p-5 shadow-md md:p-6"
        >
          <h1 id="auth-title" className="mb-4 font-heading text-2xl font-bold">
            {title}
          </h1>
          {children}
        </section>
      </div>
    </main>
  );
}
