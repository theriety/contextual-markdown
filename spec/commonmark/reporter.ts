import { execFileSync } from 'node:child_process';

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { join } from 'node:path';

import { digest, hashTree } from './evidence';

import registry from './registry.json';

import {
  isEvidenceComplete,
  summarizeConformance,
  summarizeRegistry,
} from './results';
import examples from './spec.json';

import type { Reporter, SerializedError, TestModule } from 'vitest/node';

import type { CaseResult } from './results';

/** emits source-bound evidence from actual executed Vitest cases */
export default class CommonMarkReporter implements Reporter {
  #initialHashes: Record<string, string> = {};

  /** captures source identity before execution */
  public onTestRunStart(): void {
    this.#initialHashes = hashTree(join(process.cwd(), 'src'), process.cwd());
  }

  /**
   * writes complete results, retaining skipped, failed and uncollected distinctions
   * @param modules executed test modules
   * @param unhandledErrors runner errors outside individual cases
   */
  public onTestRunEnd(
    modules: readonly TestModule[],
    unhandledErrors: readonly SerializedError[],
  ): void {
    const results = modules.flatMap((module) =>
      [...module.children.allTests()].map(
        (test): CaseResult => ({
          file: module.relativeModuleId,
          title: test.name,
          state: test.result().state,
          errors: (test.result().errors ?? []).map((error) => error.message),
        }),
      ),
    );
    const moduleErrors = modules.flatMap((module) =>
      module.errors().map((error) => ({
        file: module.relativeModuleId,
        message: error.message,
      })),
    );
    const root = process.cwd();
    const sourceHashes = hashTree(join(root, 'src'), root);
    const isSourceStable =
      JSON.stringify(sourceHashes) === JSON.stringify(this.#initialHashes);
    const summary = summarizeConformance(
      results,
      moduleErrors.length > 0 || unhandledErrors.length > 0 || !isSourceStable,
    );
    const report = {
      version: '0.31.2',
      commit: execFileSync('/usr/bin/git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8',
      }).trim(),
      dirty: execFileSync('/usr/bin/git', ['status', '--porcelain'], {
        encoding: 'utf8',
      }).trim(),
      sourceHashes,
      initialSourceHashes: this.#initialHashes,
      sourceStable: isSourceStable,
      unhandledErrors: unhandledErrors.map((error) => error.message),
      fixtureSha256: digest(
        readFileSync(join(root, 'spec/commonmark/spec.json')),
      ),
      ...summary,
      moduleErrors,
      registry: summarizeRegistry(
        registry.map((entry) => ({
          ...entry,
          tests: [
            ...entry.tests,
            ...examples
              .filter((example) =>
                entry.sections.some((section) => section === example.section),
              )
              .map((example) => ({
                file: 'spec/commonmark/conformance.spec.ts',
                title: `CM-${example.example}`,
              })),
          ],
        })),
        results,
      ),
      results,
    };
    const isVerificationComplete = isEvidenceComplete(report, report.registry);
    const directory = join(root, '.cache/commonmark');
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'report.json'),
      `${JSON.stringify({ ...report, verificationComplete: isVerificationComplete }, null, 2)}\n`,
    );
    const rows = results.map((test) => {
      const title = test.title.replaceAll('|', String.raw`\|`);

      return `| ${test.file} | ${title} | ${test.state} |`;
    });
    writeFileSync(
      join(directory, 'report.md'),
      [
        '# CommonMark execution report',
        '',
        `Source commit: ${report.commit}. Dirty state and individual source hashes are recorded in report.json.`,
        '',
        `Official fixtures: ${summary.passed}/652 passed; ${summary.collected}/652 collected. Complete: ${report.isComplete}.`,
        `Combined fixture and registry verification complete: ${isVerificationComplete}.`,
        '',
        ...moduleErrors.map(
          (error) => `Collection failure: ${error.file}: ${error.message}`,
        ),
        '',
        '| Requirement | Linked-case outcome |',
        '| --- | --- |',
        ...report.registry.map((entry) => `| ${entry.id} | ${entry.outcome} |`),
        '',
        '| File | Test | Outcome |',
        '| --- | --- | --- |',
        ...rows,
        '',
      ].join('\n'),
    );

    if (!isVerificationComplete) {
      process.exitCode = 1;
    }
  }
}
