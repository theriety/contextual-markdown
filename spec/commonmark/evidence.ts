import { createHash } from 'node:crypto';

import { readFileSync, readdirSync } from 'node:fs';

import { join, relative } from 'node:path';

import type { Dirent } from 'node:fs';

/**
 * hashes every file beneath a directory in deterministic path order
 * @param directory directory to traverse recursively
 * @param root base directory for returned relative paths
 * @returns SHA-256 digest indexed by relative file path
 */
export function hashTree(
  directory: string,
  root: string,
): Record<string, string> {
  return Object.fromEntries(
    readdirSync(directory, { withFileTypes: true })
      .sort(compareEntryNames)
      .flatMap((entry) => {
        const path = join(directory, entry.name);

        return entry.isDirectory()
          ? Object.entries(hashTree(path, root))
          : [[relative(root, path), digest(readFileSync(path))]];
      }),
  );
}

/**
 * computes a stable checksum for evidence bytes
 * @param value bytes to hash
 * @returns hexadecimal SHA-256 digest
 */
export function digest(value: Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * orders directory entries by UTF-16 code units of their names
 * @param left first entry
 * @param right second entry
 * @returns negative, zero, or positive sort order
 */
function compareEntryNames(left: Dirent, right: Dirent): number {
  return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
}
