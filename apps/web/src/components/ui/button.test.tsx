import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button';

describe('Button', () => {
  it('renders the accessible label and handles clicks', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Create agent</Button>);

    await userEvent.click(screen.getByRole('button', { name: 'Create agent' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('blocks interaction while loading', () => {
    render(<Button loading>Save prompt</Button>);
    expect(screen.getByRole('button', { name: 'Save prompt' })).toBeDisabled();
  });
});
