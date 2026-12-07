import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icons,
  useToast,
} from '@cat/ui';
import { isApiError } from '@cat/api-client';
import { Link, useNavigate } from 'react-router';
import { useCurrentUser, useSignOut } from './session';

/** Account menu in the top bar: who is signed in, and sign out. */
export function UserMenu() {
  const { data: user } = useCurrentUser();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const toast = useToast();

  if (user === undefined) return null;
  if (user === null) {
    return (
      <Link
        to="/login"
        className="inline-flex h-control items-center rounded-md px-3 text-sm font-medium text-primary-text hover:bg-hover pointer-coarse:min-h-11"
      >
        Sign in
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={`Account: ${user.displayName}`}
          className="max-w-48 pointer-coarse:min-h-11"
          icon={<Icons.CircleUser />}
        >
          <span className="truncate max-sm:sr-only">{user.displayName}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>
          <span className="block truncate">{user.displayName}</span>
          <span className="block truncate text-xs font-normal text-text-muted">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOut.isPending}
          onSelect={() =>
            signOut.mutate(undefined, {
              onSuccess: () => void navigate('/login', { replace: true }),
              onError: (error) =>
                toast({
                  tone: 'danger',
                  title: 'Could not sign out',
                  description: isApiError(error)
                    ? `The server answered with ${error.code} (status ${error.status}). You are still signed in.`
                    : 'You are still signed in.',
                }),
            })
          }
        >
          <Icons.LogOut aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
