import { AUTH_LIMITS, login } from '@cat/api-client';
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
import { setSignedIn, useCurrentUser } from './session';

export function LoginPage() {
  const client = useApiClient();
  const t = useAppT();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get('returnTo'));
  const { data: user } = useCurrentUser();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<{ email?: string; password?: string }>({});

  const signIn = useMutation({
    mutationFn: () => login(client, { email: email.trim(), password }),
    onSuccess: (signedIn) => {
      setSignedIn(queryClient, signedIn);
      void navigate(returnTo, { replace: true });
    },
  });

  if (user && !signIn.isSuccess) return <Navigate to={returnTo} replace />;

  const failure = signIn.isError ? describeAuthError(signIn.error, 'sign-in', t) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = {
      ...(email.trim() ? {} : { email: t('auth.check.emailMissing') }),
      ...(password ? {} : { password: t('auth.check.passwordMissing') }),
    };
    setMissing(next);
    if (Object.keys(next).length === 0) signIn.mutate();
  }

  return (
    <AuthLayout title={t('auth.signIn.title')}>
      {params.get('expired') === '1' && !failure && (
        <FormAlert tone="info" message={t('auth.signIn.expired')} />
      )}
      {failure && <FormAlert message={failure.message} />}
      <form noValidate onSubmit={submit} className="grid gap-4">
        <Field
          label={t('auth.field.email')}
          required
          error={missing.email ?? failure?.fields['email']}
        >
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="email"
              maxLength={AUTH_LIMITS.emailMax}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('auth.field.password')}
          required
          error={missing.password ?? failure?.fields['password']}
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" loading={signIn.isPending} className="w-full pointer-coarse:min-h-11">
          {t('auth.signIn.submit')}
        </Button>
      </form>
      <p className="mt-4 text-sm text-text-muted">
        {t('auth.signIn.newHere')}{' '}
        <Link
          to={`/register${params.get('returnTo') ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`}
          className="font-medium text-primary-text underline underline-offset-2"
        >
          {t('auth.signIn.createAccountLink')}
        </Link>
      </p>
    </AuthLayout>
  );
}
