import { describe, expect, it } from 'vitest';

import {
  isEvidenceComplete,
  summarizeConformance,
  summarizeRegistry,
} from './results';

const complete = Array.from({ length: 652 }, (_, index) => ({
  file: 'spec/commonmark/conformance.spec.ts',
  title: `CM-${index + 1} [section]`,
  state: 'passed',
  errors: [],
}));

describe('conformance evidence predicate', () => {
  it('should accept exactly one passing result for every official example', () => {
    expect(summarizeConformance(complete, false)).toMatchObject({
      isComplete: true,
      passed: 652,
      collected: 652,
    });
  });

  it.each([
    ['missing case', complete.slice(1), false],
    ['duplicated identity', [...complete.slice(1), complete[1]!], false],
    [
      'failed case',
      complete.map((test, index) =>
        index === 0 ? { ...test, state: 'failed' } : test,
      ),
      false,
    ],
    [
      'skipped case',
      complete.map((test, index) =>
        index === 0 ? { ...test, state: 'skipped' } : test,
      ),
      false,
    ],
    ['collection failure', complete, true],
    [
      'wrong test module',
      complete.map((test) => ({ ...test, file: 'other.spec.ts' })),
      false,
    ],
  ] as const)(
    'should reject seeded evidence defect: %s',
    (_, results, hasErrors) => {
      expect(summarizeConformance(results, hasErrors).isComplete).toBe(false);
    },
  );
});

describe('registry evidence', () => {
  const entry = {
    id: 'C01',
    behavior: 'line endings',
    profile: 'commonmark',
    tests: [{ file: 'behavior.spec.ts', title: 'C01' }],
  };

  it.each(['passed', 'failed', 'unverified'] as const)(
    'should require passing registry evidence in addition to official fixtures: %s',
    (outcome) => {
      expect(
        isEvidenceComplete(summarizeConformance(complete, false), [
          { ...entry, outcome },
        ]),
      ).toBe(outcome === 'passed');
    },
  );

  it('should reject an empty registry or incomplete official evidence', () => {
    expect(isEvidenceComplete(summarizeConformance(complete, false), [])).toBe(
      false,
    );
    expect(
      isEvidenceComplete(summarizeConformance([], false), [
        { ...entry, outcome: 'passed' },
      ]),
    ).toBe(false);
  });

  it.each([
    [
      'passed',
      [
        {
          file: 'behavior.spec.ts',
          title: 'C01 line endings',
          state: 'passed',
          errors: [],
        },
      ],
    ],
    [
      'failed',
      [
        {
          file: 'behavior.spec.ts',
          title: 'C01 line endings',
          state: 'failed',
          errors: ['failure'],
        },
      ],
    ],
    ['unverified', []],
    [
      'unverified',
      [
        {
          file: 'behavior.spec.ts',
          title: 'C01',
          state: 'skipped',
          errors: [],
        },
      ],
    ],
    [
      'unverified',
      [{ file: 'other.spec.ts', title: 'C01', state: 'passed', errors: [] }],
    ],
    [
      'unverified',
      [
        {
          file: 'behavior.spec.ts',
          title: 'C010',
          state: 'passed',
          errors: [],
        },
      ],
    ],
  ] as const)(
    'should report actual linked case outcome: %s',
    (outcome, results) => {
      expect(summarizeRegistry([entry], results)[0]?.outcome).toBe(outcome);
    },
  );

  it('should not equate missing test links with successful verification', () => {
    expect(
      summarizeRegistry([{ ...entry, tests: [] }], complete)[0]?.outcome,
    ).toBe('unverified');
  });
});
