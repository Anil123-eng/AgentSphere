import { describe, expect, it } from 'vitest';
import { cn, initials } from './utils';

describe('ui utilities', () => {
  it('merges conflicting tailwind classes', () => {
    expect(cn('px-2 text-sm', 'px-4')).toBe('text-sm px-4');
  });

  it('creates compact initials', () => {
    expect(initials('Anil Kumar')).toBe('AK');
    expect(initials('AgentSphere')).toBe('A');
  });
});
