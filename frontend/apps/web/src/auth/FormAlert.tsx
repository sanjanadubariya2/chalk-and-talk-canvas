import { Icons } from '@cat/ui';

export function FormAlert({
  message,
  tone = 'danger',
}: {
  message: string;
  tone?: 'danger' | 'info';
}) {
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={
        tone === 'danger'
          ? 'mb-4 flex gap-2 rounded-md bg-danger-subtle px-3 py-2 text-sm text-text'
          : 'mb-4 flex gap-2 rounded-md bg-info-subtle px-3 py-2 text-sm text-text'
      }
    >
      {tone === 'danger' ? (
        <Icons.CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
      ) : (
        <Icons.Info aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
      )}
      <span>{message}</span>
    </p>
  );
}
