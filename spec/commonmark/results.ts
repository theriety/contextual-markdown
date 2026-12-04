/** one actually executed case, including intentional non-passing states */
export interface CaseResult {
  file: string;
  title: string;
  state: string;
  errors: readonly string[];
}

/** official fixture completion is distinct from an arbitrary passing test count */
export interface ConformanceSummary {
  expected: number;
  collected: number;
  passed: number;
  failed: number;
  skipped: number;
  isComplete: boolean;
}

/** executed linked-case outcomes; passing cases alone do not claim complete feature support */
export interface RegistryResult extends RegistryEntry {
  outcome: 'passed' | 'failed' | 'unverified';
}

/** tracked behavior and the concrete case titles that establish its evidence */
export interface RegistryEntry {
  id: string;
  behavior: string;
  profile: string;
  tests: ReadonlyArray<{ file: string; title: string }>;
}

/**
 * requires both official fixtures and every linked obligation in this execution
 * @param conformance official fixture evidence
 * @param registry executed obligation evidence
 * @returns whether the combined verification gate passed
 */
export function isEvidenceComplete(
  conformance: ConformanceSummary,
  registry: readonly RegistryResult[],
): boolean {
  return (
    conformance.isComplete &&
    registry.length > 0 &&
    registry.every((entry) => entry.outcome === 'passed')
  );
}

/**
 * checks every official fixture identity exactly once and rejects incomplete evidence
 * @param results executed test results
 * @param hasErrors collection or runner error flag
 * @returns exact official-fixture completion evidence
 */
export function summarizeConformance(
  results: readonly CaseResult[],
  hasErrors: boolean,
): ConformanceSummary {
  const official = results.filter(
    (test) =>
      test.file === 'spec/commonmark/conformance.spec.ts' &&
      /^CM-\d+ /.test(test.title),
  );
  const identifiers = official.map((test) =>
    Number(/^CM-(\d+) /.exec(test.title)?.[1]),
  );
  const isIdentitiesComplete =
    identifiers.length === 652 &&
    new Set(identifiers).size === 652 &&
    identifiers.every((identifier) => identifier >= 1 && identifier <= 652);
  const passed = official.filter((test) => test.state === 'passed').length;

  return {
    expected: 652,
    collected: official.length,
    passed,
    failed: official.filter((test) => test.state === 'failed').length,
    skipped: official.filter((test) => test.state === 'skipped').length,
    isComplete: isIdentitiesComplete && passed === 652 && !hasErrors,
  };
}

/**
 * resolves registry links against the current execution only
 * @param entries required behavior inventory
 * @param results actual executed cases
 * @returns missing, failing, or passing linked-case evidence
 */
export function summarizeRegistry(
  entries: readonly RegistryEntry[],
  results: readonly CaseResult[],
): RegistryResult[] {
  return entries.map((entry) => {
    const matches = entry.tests.map((link) =>
      results.filter(
        (test) =>
          test.file === link.file &&
          (test.title === link.title ||
            test.title.startsWith(`${link.title} `)),
      ),
    );
    const hasFailure = matches.some((tests) =>
      tests.some((test) => test.state === 'failed'),
    );
    const isAllPassed =
      matches.length > 0 &&
      matches.every(
        (tests) =>
          tests.length > 0 && tests.every((test) => test.state === 'passed'),
      );

    return {
      ...entry,
      outcome: hasFailure ? 'failed' : isAllPassed ? 'passed' : 'unverified',
    };
  });
}
