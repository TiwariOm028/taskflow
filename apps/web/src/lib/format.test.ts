import { describe, expect, it } from 'vitest';
import { formatBytes, fromDateInput, isOverdue, toDateInput } from './format';
import { qs } from './api';

describe('format helpers', () => {
  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1048576)).toBe('5.0 MB');
  });
  it('detects overdue only for unfinished tasks', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(isOverdue(past, 'TODO')).toBe(true);
    expect(isOverdue(past, 'DONE')).toBe(false);
    expect(isOverdue(null, 'TODO')).toBe(false);
  });
  it('round-trips date inputs', () => {
    expect(toDateInput(fromDateInput('2026-12-24'))).toBe('2026-12-24');
    expect(fromDateInput('')).toBeNull();
  });
  it('builds query strings and drops empty values', () => {
    expect(qs({ a: 'x', b: '', c: undefined, d: ['P', 'Q'], e: 3 })).toBe('?a=x&d=P%2CQ&e=3');
    expect(qs({})).toBe('');
  });
});
