import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Root } from './Root';

describe('Root', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
  });

  it('renders the app inside the appearance provider', () => {
    localStorage.setItem('cat.ui.appearance', JSON.stringify({ theme: 'dark', density: 'auto' }));
    render(<Root />);
    expect(screen.getByRole('heading', { level: 1, name: 'Chalk-and-Talk Canvas' })).toBeVisible();
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.dataset['density']).toBe('compact');
  });
});
