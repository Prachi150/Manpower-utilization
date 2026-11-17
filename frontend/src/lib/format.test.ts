import { describe, expect, it } from 'vitest';
import { fmtTestType } from './format';

describe('fmtTestType', () => {
  it('writes the stored test types (iosense.md §1) for people', () => {
    expect(fmtTestType('testPlan')).toBe('Test Plan');
    expect(fmtTestType('Reliability')).toBe('Reliability');
    expect(fmtTestType('MP')).toBe('MP');
    expect(fmtTestType(' reliability ')).toBe('Reliability');
  });
});
