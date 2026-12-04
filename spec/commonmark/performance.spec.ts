import { mkdirSync, writeFileSync } from 'node:fs';

import { cpus } from 'node:os';

import { join } from 'node:path';

import { performance } from 'node:perf_hooks';

import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import { hashTree } from './evidence';

const root = process.cwd();

const families = [
  { name: 'unmatched brackets', source: (size: number) => '['.repeat(size) },
  { name: 'unmatched images', source: (size: number) => '!['.repeat(size) },
  {
    name: 'one closing bracket',
    source: (size: number) => `${'['.repeat(size)}]`,
  },
  {
    name: 'unmatched emphasis',
    source: (size: number) => `a${'*'.repeat(size)}`,
  },
  {
    name: 'valid long label',
    source: (size: number) => `[${'a'.repeat(size)}](https://example.com)`,
  },
];

describe('increasing-input measurements', () => {
  it('should measure every increasing input and emit source-bound samples [AUD-P01, AUD-P02, SEC-P2-002]', () => {
    const initialSourceHashes = hashTree(join(root, 'src'), root);
    const measurements = [
      ...families.flatMap((family) =>
        [128, 512, 2048, 8192].flatMap((size) =>
          measure(family.name, size, family.source(size)),
        ),
      ),
      ...[8, 32, 128, 512].flatMap((size) =>
        measure(
          'normal blocks',
          size,
          '# Heading\n\nA **strong** [link](https://example.com).\n\n'.repeat(
            size,
          ),
        ),
      ),
      ...[8, 32, 96].flatMap((size) =>
        measure('nested blocks', size, createNestedSource(size)),
      ),
      ...[128, 512, 2048, 8192].flatMap((size) =>
        measure(
          'contiguous definitions',
          size,
          Array.from({ length: size }, (_, index) => `[a${index}]: /x`).join(
            '\n',
          ),
        ),
      ),
    ];

    const sourceHashes = hashTree(join(root, 'src'), root);
    const directory = join(root, '.cache/commonmark');
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'measurements.json'),
      `${JSON.stringify(
        {
          runtime: process.version,
          platform: process.platform,
          architecture: process.arch,
          cpu: cpus()[0]?.model,
          initialSourceHashes,
          sourceHashes,
          sourceStable:
            JSON.stringify(initialSourceHashes) ===
            JSON.stringify(sourceHashes),
          harnessHashes: hashTree(join(root, 'spec/commonmark'), root),
          notes:
            'Three samples; no forced GC. Heap/RSS snapshots are not peak allocation. Timings exclude semantic verification. No asymptotic or hardware-independent timing claim.',
          measurements,
        },
        null,
        2,
      )}\n`,
    );
  }, 120_000);
  it('should reject over-budget nested source without a stack overflow [AUD-P02]', () => {
    expect(() => parse(createNestedSource(130))).toThrow(/nest|depth|limit/i);
  });
});

function createNestedSource(size: number): string {
  return Array.from(
    { length: size },
    (_, index) => `${'  '.repeat(index)}:: custom:box`,
  ).join('\n');
}

function measure(family: string, size: number, source: string): object[] {
  return [0, 1, 2].map((sample) => {
    const before = process.memoryUsage();
    const start = performance.now();
    const tree = parse(source).json();
    const parsed = performance.now();
    const output = stringify(tree, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });
    const written = performance.now();
    const after = process.memoryUsage();
    const measurement = {
      family,
      size,
      sample,
      inputUnits: source.length,
      inputBytes: Buffer.byteLength(source),
      outputUnits: output.length,
      parseMs: parsed - start,
      stringifyMs: written - parsed,
      heapBefore: before.heapUsed,
      heapAfter: after.heapUsed,
      rssAfter: after.rss,
    };
    const reparsed = parse(output).json();
    expect(normalize(reparsed)).toEqual(normalize(tree));
    expect(
      stringify(reparsed, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      }),
    ).toBe(output);

    return measurement;
  });
}
