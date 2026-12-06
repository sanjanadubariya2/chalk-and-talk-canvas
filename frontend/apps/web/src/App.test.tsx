import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the product name as the main heading', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Chalk-and-Talk Canvas' }),
    ).toBeInTheDocument();
  });

  it('states that boards are not available yet instead of faking them', () => {
    render(<App />);
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
  });
});
