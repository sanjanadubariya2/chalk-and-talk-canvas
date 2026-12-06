import { AUTH_LIMITS, register } from '@cat/api-client';
import { Button, Field, Input } from '@cat/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { describeAuthError } from './auth-errors';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { safeReturnTo } from './return-to';
import { setSignedIn, useCurrentUser } from './session';

type Fields = 'displayName' | 'email' | 'password';

/** Client-side checks mirror the API contract §3; the server validates again. */
export function validateRegistration(values: Record<Fields, string>): Partial<Record<Fields, string>> {
  const errors: Partial<Record<Fields, string>> = {};
  const name = values.displayName.trim();
  if (!name) errors.displayName = 'Enter your name.';
  else if (name.length > AUTH_LIMITS.displayNameMax) {
    errors.displayName = `Use at most ${AUTH_LIMITS.displayNameMax} characters.`;
  }
  const email = values.email.trim();
  if (!email) errors.email = 'Enter your email address.';
  else if (email.length > AUTH_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (values.password.length < AUTH_LIMITS.passwordMin) {
    errors.password = `Use at least ${AUTH_LIMITS.passwordMin} characters.`;
  } else if (values.password.length > AUTH_LIMITS.passwordMax) {
    errors.password = `Use at most ${AUTH_LIMITS.passwordMax} characters.`;
  }
  return errors;
}

export function RegisterPage() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get('returnTo'));
  const { data: user } = useCurrentUser();
  const [values, setValues] = useState<Record<Fields, string>>({
    displayName: '',
    email: '',
    password: '',
  });
  const [invalid, setInvalid] = useState<Partial<Record<Fields, string>>>({});

  const create = useMutation({
    mutationFn: () =>
      register(client, {
        displayName: values.displayName.trim(),
        email: values.email.trim(),
        password: values.password,
      }),
    onSuccess: (created) => {
      setSignedIn(queryClient, created);
      void navigate(returnTo, { replace: true });
    },
  });

  if (user && !create.isSuccess) return <Navigate to={returnTo} replace />;

  const failure = create.isError ? describeAuthError(create.error, 'register') : null;
  const errorFor = (field: Fields) => invalid[field] ?? failure?.fields[field];
  const set = (field: Fields) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [field]: e.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const errors = validateRegistration(values);
    setInvalid(errors);
    if (Object.keys(errors).length === 0) create.mutate();
  }

  return (
    <AuthLayout title="Create an account">
      {failure && <FormAlert message={failure.message} />}
      <form noValidate onSubmit={submit} className="grid gap-4">
        <Field label="Your name" required error={errorFor('displayName')}>
          {(p) => (
            <Input
              {...p}
              autoComplete="name"
              maxLength={AUTH_LIMITS.displayNameMax}
              value={values.displayName}
              onChange={set('displayName')}
            />
          )}
        </Field>
        <Field label="Email" required error={errorFor('email')}>
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="email"
              maxLength={AUTH_LIMITS.emailMax}
              value={values.email}
              onChange={set('email')}
            />
          )}
        </Field>
        <Field
          label="Password"
          required
          hint={`${AUTH_LIMITS.passwordMin} to ${AUTH_LIMITS.passwordMax} characters.`}
          error={errorFor('password')}
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              maxLength={AUTH_LIMITS.passwordMax}
              value={values.password}
              onChange={set('password')}
            />
          )}
        </Field>
        <Button type="submit" loading={create.isPending} className="w-full pointer-coarse:min-h-11">
          Create account
        </Button>
      </form>
      <p className="mt-4 text-sm text-text-muted">
        Already have an account?{' '}
        <Link
          to={`/login${params.get('returnTo') ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`}
          className="font-medium text-primary-text underline underline-offset-2"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
