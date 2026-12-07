import { AUTH_LIMITS, register } from '@cat/api-client';
import { Button, Field, Input } from '@cat/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { useAppT } from '../i18n/use-app-t';
import { describeAuthError } from './auth-errors';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { safeReturnTo } from './return-to';
import { validateRegistration, type RegistrationField as Fields } from './validate-registration';
import { setSignedIn, useCurrentUser } from './session';

export function RegisterPage() {
  const client = useApiClient();
  const t = useAppT();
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

  const failure = create.isError ? describeAuthError(create.error, 'register', t) : null;
  const errorFor = (field: Fields) => invalid[field] ?? failure?.fields[field];
  const set = (field: Fields) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [field]: e.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const errors = validateRegistration(values, t);
    setInvalid(errors);
    if (Object.keys(errors).length === 0) create.mutate();
  }

  return (
    <AuthLayout title={t('auth.register.title')}>
      {failure && <FormAlert message={failure.message} />}
      <form noValidate onSubmit={submit} className="grid gap-4">
        <Field label={t('auth.field.name')} required error={errorFor('displayName')}>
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
        <Field label={t('auth.field.email')} required error={errorFor('email')}>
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
          label={t('auth.field.password')}
          required
          hint={t('auth.register.passwordHint', {
            min: AUTH_LIMITS.passwordMin,
            max: AUTH_LIMITS.passwordMax,
          })}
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
          {t('auth.register.submit')}
        </Button>
      </form>
      <p className="mt-4 text-sm text-text-muted">
        {t('auth.register.haveAccount')}{' '}
        <Link
          to={`/login${params.get('returnTo') ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`}
          className="font-medium text-primary-text underline underline-offset-2"
        >
          {t('auth.register.signInLink')}
        </Link>
      </p>
    </AuthLayout>
  );
}
