import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../cn';

const control =
  'w-full rounded-sm border border-border-strong bg-surface text-sm text-text placeholder:text-text-subtle ' +
  'transition-[border-color,box-shadow] duration-(--cat-duration-fast) ' +
  'focus:outline-none focus:border-primary focus:ring-3 focus:ring-primary-subtle ' +
  'aria-invalid:border-danger aria-invalid:focus:ring-danger-subtle disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:opacity-60 ' +
  'pointer-coarse:min-h-11';

export function Input({
  className,
  ref,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cn(control, 'h-control px-3', className)} {...rest} />;
}

export function TextArea({
  className,
  ref,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return (
    <textarea
      ref={ref}
      className={cn(
        control,
        'min-h-[calc(var(--cat-control-h)*2.4)] resize-y px-3 py-2',
        className,
      )}
      {...rest}
    />
  );
}

export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  required?: boolean;
}

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  /** When set, the control is marked invalid and the message is announced with it. */
  error?: ReactNode;
  required?: boolean;
  /** Receives the props that wire the control to its label, hint and error. */
  children: (control: FieldControlProps) => ReactNode;
  className?: string;
}

/** Label, hint and error wiring for any control: <Field label="Title">{(p) => <Input {...p} />}</Field> */
export function Field({ label, hint, error, required, children, className }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
  const controlProps: FieldControlProps = {
    id,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(error ? { 'aria-invalid': true as const } : {}),
    ...(required ? { required: true } : {}),
  };
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            {' '}
            *
          </span>
        )}
      </label>
      {children(controlProps)}
      {hint && (
        <p id={hintId} className="text-xs text-text-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
