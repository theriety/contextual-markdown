import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { hash } from '#hash';
import { toRoot } from '#mdcx';
import { parse, parseWithExtents } from '#parse';
import { ParseError } from '#parser/errors';
import { patch } from '#patch';
import { PatchError } from '#patcher/errors';
import { getLayout } from '#patcher/layout';
import { planPatch } from '#patcher/plan';
import { select } from '#select';
import { stringify } from '#stringify';
import { getChildren } from '#tree';

import type { PatchEdit } from '#patcher/types';
import type { NodeMatch } from '#selector/types';

import type { MdcxNode, MdcxRoot, NodeShape, SourceRange } from '#types';

/** a JSON tree node, mutable for building the expected tree */
interface Tree {
  type: string;
  value?: unknown;
  ref?: string;
  kind?: string;
  attributes?: Record<string, unknown>;
  spread?: unknown;
  ordered?: unknown;
  start?: unknown;
  range?: SourceRange;
  children?: Tree[];
}

/** a batch of the oracle with the tree it asks for */
interface Batch {
  /** name of the batch in a failure */
  readonly label: string;
  readonly edits: readonly PatchEdit[];
  /** builds the tree the batch asks for */
  readonly expect: () => Tree;
  /** whether the README documents the batch as unsupported */
  readonly isDocumented?: boolean;
}

/** one edit of the oracle with the tree change it requests */
interface Operation {
  readonly name: string;
  /** builds the edit, or nothing when the target cannot take it */
  readonly edit: (match: NodeMatch, source: string) => PatchEdit | undefined;
  /** applies the edit to the target's siblings, or to the target alone */
  readonly mutate: (siblings: Tree[], index: number, source: string) => void;
}

const FIXTURES = new URL('fixtures/', import.meta.url);

/** every node of every fixture is edited nine ways in three line-break styles */
const TIMEOUT = 60_000;

const OPERATIONS: readonly Operation[] = [
  {
    name: 'remove',
    edit: (target) => ({ action: 'remove', target }),
    mutate: (siblings, index) => siblings.splice(index, 1),
  },
  {
    name: 'replace with itself',
    edit: (target) => ({ action: 'replace', target, content: target.node }),
    mutate: () => undefined,
  },
  {
    name: 'insert a node after',
    edit: (target) => ({
      action: 'insert',
      target,
      position: 'after',
      content: stripRefs(target.node) as NodeShape,
    }),
    mutate: (siblings, index) =>
      siblings.splice(index + 1, 0, stripRefs(siblings[index])),
  },
  {
    name: 'insert a node before',
    edit: (target) => ({
      action: 'insert',
      target,
      position: 'before',
      content: stripRefs(target.node) as NodeShape,
    }),
    mutate: (siblings, index) =>
      siblings.splice(index, 0, stripRefs(siblings[index])),
  },
  {
    name: 'insert its source after',
    // a copy of a node with references would repeat them
    edit: (target, source) =>
      JSON.stringify(target.node).includes('"ref"')
        ? undefined
        : {
            action: 'insert',
            target,
            position: 'after',
            content: sourceOf(target, source),
          },
    mutate: (siblings, index) =>
      siblings.splice(index + 1, 0, structuredClone(siblings[index]!)),
  },
  {
    name: 'set an attribute',
    edit: (target) => ({
      action: 'setAttribute',
      target,
      key: 'oracle',
      value: 1,
    }),
    mutate: (siblings, index) => {
      const node = siblings[index]!;
      node.attributes = { ...node.attributes, oracle: 1 };
    },
  },
  {
    name: 'delete an attribute',
    edit: (target) => {
      const [key] = Object.keys((target.node as Tree).attributes ?? {});

      return key === undefined
        ? undefined
        : { action: 'deleteAttribute', target, key };
    },
    mutate: (siblings, index) => {
      const node = siblings[index]!;
      const [key] = Object.keys(node.attributes!);
      const { [key!]: _deleted, ...rest } = node.attributes!;
      node.attributes = rest;
    },
  },
  replaceText('replace text', 'zz'),
  replaceText('replace text across lines', 'zz\nzz'),
];

/**
 * builds an operation that replaces the first word of a node's first text
 * or code
 * @param name operation name
 * @param replacement text written instead of the word
 * @returns the operation
 */
function replaceText(name: string, replacement: string): Operation {
  return {
    name,
    edit: (target) => {
      const search = findWord(target.node as Tree);

      return search === undefined
        ? undefined
        : { action: 'replaceText', target, search, replacement };
    },
    mutate: (siblings, index) => {
      const text = findText(siblings[index]!)!;
      text.value = String(text.value).replace(
        findWord(text)!,
        () => replacement,
      );
    },
  };
}

/**
 * patches a source with the planner alone, without the post-condition
 * @param source document source
 * @param edits edits of the batch
 * @returns the source the planned splices write
 */
function dryRun(source: string, edits: readonly PatchEdit[]): string {
  const { document, extents, definitions, readInline } = parseWithExtents(
    source,
    {},
  );
  const plan = planPatch(
    {
      text: source,
      root: toRoot(document),
      newline: /\r\n?|\n/.exec(source)?.[0] ?? '\n',
      extents,
      definitions,
      readInline,
    },
    edits,
  );

  return [...plan.splices]
    .sort((left, right) => right.start - left.start)
    .reduce(
      (text, splice) =>
        `${text.slice(0, splice.start)}${splice.text}${text.slice(splice.end)}`,
      source,
    );
}

/**
 * copies a node without any reference, so a copy can sit beside its original
 * @param node node to copy
 * @returns the copy
 */
function stripRefs(node: unknown): Tree {
  const { ref: _ref, children, ...rest } = node as Tree;

  return children === undefined
    ? rest
    : { ...rest, children: children.map(stripRefs) };
}

/**
 * measures how much of a container prefix a continuation line repeats
 * @param line continuation line
 * @param prefix the first line's prefix, its marker characters as spaces
 * @returns the length of the repeated part
 */
function measureShared(line: string, prefix: string): number {
  const index = [...prefix].findIndex((char, at) => line[at] !== char);

  return index === -1 ? prefix.length : index;
}

/**
 * reads the source a node was parsed from, without the container prefix its
 * later lines repeat
 * @param match the node's match
 * @param source document source
 * @returns its source text as written at the top level
 */
function sourceOf(match: NodeMatch, source: string): string {
  const start = match.range!.start.offset!;
  const lineStart =
    Math.max(
      source.lastIndexOf('\n', start - 1),
      source.lastIndexOf('\r', start - 1),
    ) + 1;
  const prefix = source.slice(lineStart, start).replace(/[^ \t>]/g, ' ');

  return source
    .slice(start, match.range!.end.offset)
    .split(/(?<=\r\n|\r(?!\n)|\n)/)
    .map((line, index) =>
      index > 0 ? line.slice(measureShared(line, prefix)) : line,
    )
    .join('');
}

/** nodes whose value is the text a replacement edits */
const TEXTUAL = new Set(['text', 'code']);

/**
 * finds the first text or code node with a word
 * @param node node to search
 * @returns the node, if any
 */
function findText(node: Tree): Tree | undefined {
  return TEXTUAL.has(node.type) && findWord(node) !== undefined
    ? node
    : node.children?.map(findText).find((text) => text !== undefined);
}

/**
 * finds the first word of a node's first text or code
 * @param node node to search
 * @returns the word, if any
 */
function findWord(node: Tree): string | undefined {
  return TEXTUAL.has(node.type)
    ? /[a-z]{3,}/i.exec(String(node.value))?.[0]
    : (node.children ?? []).map(findWord).find((word) => word !== undefined);
}

/**
 * parents whose phrasing the parser trims at both edges, and inline parents
 * whose edges a removal trims: emphasis cannot end with a space
 */
const TRIMMED = new Set([
  'paragraph',
  'heading',
  'tableCell',
  'emphasis',
  'strong',
  'delete',
  'link',
  'linkReference',
]);

/**
 * reduces a tree to what an edit decides, so the harmless differences
 * between a tree edited in place and its source parsed again compare equal:
 * adjacent plain text merges into one; a removal between two spaces keeps
 * one of them; spaces at the edges of a line or a block are dropped, as the
 * parser drops them; and GFM pads a short body row with empty cells. Code
 * values and list spacing are kept exactly, and a removal that joins two
 * lines of a paragraph leaves one line break between them
 * @param node node to reduce
 * @returns the reduced node
 */
function normalize(node: Tree): Tree {
  const { children, range: _range, ...rest } = node;

  if (children === undefined) {
    return rest;
  }

  const merged = mergeText(children.map(normalize)).map((child) =>
    isPlainText(child)
      ? {
          ...child,
          value: String(child.value)
            .replace(/[ \t]+/g, ' ')
            .replace(/ ?(\r\n|\r|\n) ?/g, '$1')
            .replace(/(\r\n|\r|\n)+/g, '$1'),
        }
      : child,
  );
  const trimmed = TRIMMED.has(node.type) ? trimEdges(merged) : merged;
  const kept = trimmed.filter(
    (child) => !(isPlainText(child) && child.value === ''),
  );

  return {
    ...rest,
    children: node.type === 'table' ? padRows(kept) : kept,
  };
}

/**
 * merges adjacent plain text into one node
 * @param children reduced children
 * @returns the children with each run of plain text merged
 */
function mergeText(children: readonly Tree[]): Tree[] {
  return children.reduce<Tree[]>((result, child) => {
    const previous = result.at(-1);

    return previous !== undefined && isPlainText(previous) && isPlainText(child)
      ? [
          ...result.slice(0, -1),
          {
            type: 'text',
            value: `${String(previous.value)}${String(child.value)}`,
          },
        ]
      : [...result, child];
  }, []);
}

/**
 * drops the spaces a block's or inline parent's phrasing starts or ends
 * with, or that meet a hard break
 * @param children merged children of a trimmed parent
 * @returns the children with the edge text trimmed
 */
function trimEdges(children: readonly Tree[]): Tree[] {
  return children.map((child, index) => {
    if (!isPlainText(child)) {
      return child;
    }

    // the spaces before a hard break are not content
    const isFirst = index === 0 || children[index - 1]!.type === 'break';
    const isLast =
      index === children.length - 1 || children[index + 1]!.type === 'break';
    const value = String(child.value);
    const start = isFirst ? value.trimStart() : value;

    return { ...child, value: isLast ? start.trimEnd() : start };
  });
}

/**
 * pads every body row with empty cells to the header's column count
 * @param rows reduced rows of a table
 * @returns the rows, each at least as wide as the header
 */
function padRows(rows: readonly Tree[]): Tree[] {
  const columns = rows[0]?.children?.length ?? 0;

  return rows.map((row) => {
    const cells = row.children ?? [];
    const padding = Array.from(
      { length: Math.max(0, columns - cells.length) },
      () => ({ type: 'tableCell', children: [] }),
    );

    return { ...row, children: [...cells, ...padding] };
  });
}

/**
 * checks whether a node is text without metadata
 * @param node node to check
 * @returns whether it merges with adjacent plain text
 */
function isPlainText(node: Tree): boolean {
  return (
    node.type === 'text' &&
    node.ref === undefined &&
    (node.kind ?? 'common') === 'common' &&
    Object.keys(node.attributes ?? {}).length === 0
  );
}

/**
 * drops the cells GFM added to pad short rows, counting the cells each row
 * writes in its source: they have no source, so an edit never keeps them,
 * and the reparsed row pads itself anew to the header's width
 * @param node node of the original tree
 * @param source document source
 */
function dropPadding(node: Tree, source: string): void {
  if (node.type === 'tableRow') {
    const row = source
      .slice(node.range!.start.offset, node.range!.end.offset)
      .trim()
      .replace(/^\|/, '')
      .replace(/(?<!\\)\|$/, '');

    node.children = node.children!.slice(0, row.split(/(?<!\\)\|/).length);
  }

  node.children?.forEach((child) => dropPadding(child, source));
}

/**
 * sets the spacing of an edited list as the parser reads it: a list is
 * loose when an item is, or when a blank line separates two of its items
 * @param list list whose items an edit changed, or which holds the edited item
 * @param source document source
 * @param original the list's original items
 */
function respace(list: Tree, source: string, original: readonly Tree[]): void {
  const items = list.children ?? [];
  const isSpacedApart = original.some((previous, index) => {
    const next = original[index + 1];

    return (
      next !== undefined &&
      /(?:\r\n|\r(?!\n)|\n)[ \t>]*(?:\r\n|\r(?!\n)|\n)/.test(
        source.slice(previous.range!.end.offset, next.range!.start.offset),
      )
    );
  });

  list.spread =
    items.some((entry) => entry.spread === true) ||
    (items.length > 1 && isSpacedApart);

  // an ordered list starts at the number its first item is written with
  const [first] = items;

  if (list.ordered === true && first?.range !== undefined) {
    list.start = Number(/\d+/.exec(source.slice(first.range.start.offset))![0]);
  }
}

/**
 * builds the tree an edit asks for from the original tree
 * @param source document source
 * @param path structural path of the target
 * @param operation the edit's tree change
 * @returns the expected tree
 */
function expectTree(
  source: string,
  path: NodeMatch['path'],
  operation: Operation,
): Tree {
  const tree = parse(source).json() as unknown as Tree;
  dropPadding(tree, source);
  const parentPath = path.slice(0, -2);
  const parent = reach(tree, parentPath);
  const grandparent = reach(tree, parentPath.slice(0, -2));
  const original = [...parent.children!];
  const items = [...(grandparent.children ?? [])];
  operation.mutate(parent.children!, Number(path.at(-1)), source);

  // an item is loose when a blank line separates two of its blocks, which
  // inserting a block into an item writes, and tight with one block
  if (parent.type === 'list') {
    respace(parent, source, original);
  } else if (parent.type === 'listItem') {
    parent.spread =
      parent.children!.length > original.length ||
      (parent.children!.length > 1 && parent.spread === true);
    respace(grandparent, source, items);
  }

  // a list left without items goes with them
  if (parent.type === 'list' && parent.children!.length === 0) {
    grandparent.children!.splice(Number(parentPath.at(-1)), 1);
  }

  return tree;
}

/**
 * hashes a tree after reducing it
 * @param tree tree to hash
 * @returns the hash of the reduced tree
 */
function digest(tree: unknown): string {
  return hash(normalize(tree as Tree));
}

/**
 * writes a tree with every annotation category and reads its blocks back
 * @param tree tree to write
 * @returns the digest of each block as read back, or none if not writable
 */
function readBack(tree: Tree): string[] | undefined {
  try {
    const written = stringify(tree as unknown as MdcxRoot<string>, {
      includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
    });

    return (parse(written).json() as unknown as Tree).children!.map(digest);
  } catch {
    return undefined;
  }
}

/**
 * checks whether the blocks a batch changed can be written: `stringify`
 * writes the whole tree, so neighbours and definitions still apply, and
 * every block that reads back differently must be one the original source
 * could not round-trip either, so an unwritable block the edits left alone
 * does not mask a refusal
 * @param tree expected tree
 * @param source document source
 * @returns whether the changed blocks are representable
 */
function isWritable(tree: Tree, source: string): boolean {
  const original = parse(source).json() as unknown as Tree;
  dropPadding(original, source);
  const before = original.children!.map(digest);
  const stuck = new Set(
    before.filter((block, index) => readBack(original)?.[index] !== block),
  );
  const after = tree.children!.map(digest);
  const back = readBack(tree);

  return (
    back?.length === after.length &&
    after.every((block, index) => back[index] === block || stuck.has(block))
  );
}

/**
 * checks one batch both ways: an accepted result is the requested tree, and
 * a refusal, by the planner or the post-condition, leaves a tree nothing
 * could write or one the README documents as unsupported
 * @param source document source
 * @param batch edits with the tree they ask for
 * @returns a description of the disagreement, if any
 */
function check(source: string, batch: Batch): string | undefined {
  const { label, edits, expect, isDocumented = false } = batch;
  let dry: string;

  try {
    dry = dryRun(source, edits);
  } catch (error) {
    return !isDocumented && !isDeclined(error) && isWritable(expect(), source)
      ? `${label}: refused a writable result (${describeError(error)})`
      : undefined;
  }

  const expected = digest(expect());

  try {
    const result = patch(source, edits);

    return digest(result.document.json()) === expected
      ? undefined
      : `${label}: accepted a wrong result (${JSON.stringify(dry)})`;
  } catch (error) {
    // a patched source that does not parse is refused as a ParseError
    if (!(error instanceof PatchError || error instanceof ParseError)) {
      return `${label}: ${String(error)}`;
    }

    return !isDocumented && !isDeclined(error) && isWritable(expect(), source)
      ? `${label}: refused a writable result (${describeError(error)}, ${JSON.stringify(dry)})`
      : undefined;
  }
}

/**
 * checks whether a refusal declines the edit itself, as README's error
 * table documents: a malformed edit, a search that names several places,
 * or an edit that cannot be written in place, unlike a result the planner
 * wrote wrong
 * @param error thrown value
 * @returns whether the refusal declines the edit by design
 */
function isDeclined(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof PatchError &&
      ['ambiguous', 'unsupported'].includes(error.code))
  );
}

/**
 * names a planner refusal
 * @param error thrown value
 * @returns its code and message
 */
function describeError(error: unknown): string {
  return error instanceof PatchError
    ? `${error.code}: ${error.message}`
    : String(error);
}

/**
 * checks whether an edit is one the README documents as refused: editing a
 * cell GFM added to pad a short row, removing the only node of inline
 * content or of a list item, a line break written into a one-line block, the removal of the
 * spaces that kept two inline nodes apart, or a copy that joins its
 * neighbour
 * @param operation the edit's tree change
 * @param match target of the edit
 * @param document original tree without padding cells, and its source
 * @param document.tree original tree without padding cells
 * @param document.source source the tree was parsed from
 * @returns whether the planner refuses the edit by design
 */
function isUnsupported(
  operation: Operation,
  match: NodeMatch,
  { tree, source }: { tree: Tree; source: string },
): boolean {
  const siblings = reach(tree, match.path.slice(0, -2)).children!;
  const index = Number(match.path.at(-1));
  const node = match.node as Tree;

  switch (operation.name) {
    case 'remove':
      return (
        index >= siblings.length ||
        (siblings.length === 1 &&
          (getLayout(match.node as MdcxNode<string>) === 'phrasing' ||
            reach(tree, match.path.slice(0, -2)).type === 'listItem')) ||
        isSeparator(siblings, index)
      );
    case 'replace text across lines':
      return isLineBound(match, tree, source);
    case 'insert its source after':
      return index >= siblings.length || isJoining(node, source, match);
    case 'insert a node after':
    case 'insert a node before':
      return index >= siblings.length || node.type === 'inlineCode';
    default:
      return index >= siblings.length;
  }
}

/** inline nodes whose writing joins a neighbour of the same type */
const JOINING = new Set(['emphasis', 'strong', 'delete', 'inlineCode']);

/**
 * checks whether a node is the only space between two inline nodes that
 * would join without it, or the last node after a hard break, which then
 * ends its parent where no source can write one
 * @param siblings the node's siblings
 * @param index the node's index
 * @returns whether removing the node leaves an unwritable neighbour
 */
function isSeparator(siblings: readonly Tree[], index: number): boolean {
  const [before, node, after] = siblings.slice(index - 1, index + 2);

  return (
    index > 0 &&
    ((after === undefined && before?.type === 'break') ||
      (node?.type === 'text' &&
        /^\s*$/.test(String(node.value)) &&
        before?.type === after?.type &&
        JOINING.has(String(before?.type))))
  );
}

/**
 * checks whether a node's source copied right after it joins it: the source
 * is written as given, so two emphases, code spans, hard breaks, lists of
 * one bullet, or indented code blocks side by side read as one
 * @param node node to copy
 * @param source document source
 * @param match the node's match
 * @returns whether the copy joins the node
 */
function isJoining(node: Tree, source: string, match: NodeMatch): boolean {
  return (
    JOINING.has(node.type) ||
    ['break', 'list'].includes(node.type) ||
    (node.type === 'code' && !/^(`{3,}|~{3,}|::)/.test(sourceOf(match, source)))
  );
}

/**
 * checks whether a target's first text sits in a block written on one line,
 * an ATX heading or a table cell, where a line break cannot be written
 * @param match target of the edit
 * @param tree original tree without padding cells
 * @param source document source
 * @returns whether a line break in the text would end the block
 */
function isLineBound(match: NodeMatch, tree: Tree, source: string): boolean {
  const ancestors = match.path
    .map((_, index) => match.path.slice(0, index + 1))
    .filter((path) => path.length % 2 === 0)
    .map((path) => reach(tree, path));
  const descend = (node: Tree): Tree[] => {
    const child = node.children?.find((item) => findText(item) !== undefined);

    return child === undefined ? [] : [child, ...descend(child)];
  };

  return [...ancestors, ...descend(match.node as Tree)].some(
    (node) =>
      node.type === 'tableCell' ||
      (node.type === 'heading' &&
        !/[\r\n]/.test(
          source.slice(node.range!.start.offset, node.range!.end.offset),
        )),
  );
}

/**
 * finds a node of a tree by its structural path
 * @param tree tree to search
 * @param path structural path
 * @returns the node at the path
 */
function reach(tree: Tree, path: NodeMatch['path']): Tree {
  return path.reduce<Tree>(
    (node, step) => (node as unknown as Record<string, Tree>)[step]!,
    tree,
  );
}

/**
 * lists the batches of two edits under one phrasing parent: a text edit of
 * the parent's first word and the removal or a source copy of another child
 * @param source document source
 * @param match a phrasing parent
 * @returns each batch with its label and the tree it asks for
 */
function listBatches(source: string, match: NodeMatch): Batch[] {
  const node = match.node as Tree;
  const text = findText(node);
  const word = text === undefined ? undefined : findWord(text);
  const extent = source.slice(
    match.range!.start.offset,
    match.range!.end.offset,
  );

  // the text edit must name one place in the parent
  if (word === undefined || extent.split(word).length !== 2) {
    return [];
  }

  const textEdit: PatchEdit = {
    action: 'replaceText',
    target: match,
    search: word,
    replacement: 'zz',
  };
  const expectWith = (mutate: (children: Tree[]) => void) => (): Tree => {
    const tree = parse(source).json() as unknown as Tree;
    dropPadding(tree, source);
    const parent = reach(tree, match.path);
    const edited = findText(parent)!;
    edited.value = String(edited.value).replace(word, () => 'zz');
    mutate(parent.children!);

    return tree;
  };

  return select(parse(source), {})
    .filter(
      (child) =>
        child.path.length === match.path.length + 2 &&
        JSON.stringify(child.path.slice(0, -2)) ===
          JSON.stringify(match.path) &&
        !JSON.stringify(child.node).includes(JSON.stringify(text)),
    )
    .flatMap((child) => {
      const index = Number(child.path.at(-1));
      const label = `text edit with %s ${JSON.stringify(child.path)}`;
      const removal = {
        label: label.replace('%s', 'remove'),
        edits: [textEdit, { action: 'remove', target: child } as PatchEdit],
        expect: expectWith((children) => children.splice(index, 1)),
        isDocumented: isSeparator((match.node as Tree).children!, index),
      };
      const insertion = {
        label: label.replace('%s', 'insert its source after'),
        edits: [
          textEdit,
          {
            action: 'insert',
            target: child,
            position: 'after',
            content: sourceOf(child, source),
          } as PatchEdit,
        ],
        expect: expectWith((children) =>
          children.splice(index + 1, 0, structuredClone(children[index]!)),
        ),
        isDocumented: isJoining(child.node as Tree, source, child),
      };

      // a copy of a node with references would repeat them
      const hasRefs = JSON.stringify(child.node).includes('"ref"');

      return [removal, insertion].slice(0, hasRefs ? 1 : 2);
    });
}

/**
 * lists the batches of several edits among a phrasing parent's nodes with
 * metadata or children: the removal of each node with the next, of every
 * such node, and of each node with its own source inserted in its place
 * @param source document source
 * @param match a phrasing parent
 * @returns each batch with its label and the tree it asks for
 */
function listRemovalBatches(source: string, match: NodeMatch): Batch[] {
  const children = select(parse(source), {}).filter(
    (child) =>
      child.path.length === match.path.length + 2 &&
      JSON.stringify(child.path.slice(0, -2)) === JSON.stringify(match.path),
  );
  const nodes = children.filter(({ node }) => !isPlainText(node as Tree));
  const expectWithout = (removed: readonly NodeMatch[]) => (): Tree => {
    const tree = parse(source).json() as unknown as Tree;
    dropPadding(tree, source);
    const parent = reach(tree, match.path);
    const indexes = new Set(removed.map(({ path }) => Number(path.at(-1))));
    parent.children = parent.children!.filter(
      (_, index) => !indexes.has(index),
    );

    return tree;
  };
  const remove = (targets: readonly NodeMatch[]): Batch => ({
    label: `remove ${targets.map(({ path }) => JSON.stringify(path)).join(' and ')}`,
    edits: targets.map((target) => ({ action: 'remove', target })),
    expect: expectWithout(targets),
    isDocumented: targets.length === children.length,
  });
  const pairs = nodes
    .slice(1)
    .map((next, index) => remove([nodes[index]!, next]));
  const every = nodes.length > 2 ? [remove(nodes)] : [];
  // a copy of a node with references would repeat them
  const swaps = nodes
    .filter(({ node }) => !JSON.stringify(node).includes('"ref"'))
    .map(
      (target): Batch => ({
        label: `remove and insert its source after ${JSON.stringify(target.path)}`,
        edits: [
          { action: 'remove', target },
          {
            action: 'insert',
            target,
            position: 'after',
            content: sourceOf(target, source),
          },
        ],
        expect: expectWithout([]),
        isDocumented: isJoining(target.node as Tree, source, target),
      }),
    );

  return [...pairs, ...every, ...swaps];
}

/**
 * lists a text edit of each code block whose search spans its first two
 * lines as written, with any container prefix or indentation between them
 * @param source document source
 * @returns each batch with its label and the tree it asks for
 */
function listCodeBatches(source: string): Batch[] {
  return select(parse(source), { node: 'common:code' })
    .map((match): Batch | undefined => {
      const value = String((match.node as Tree).value);
      const [first = '', second = ''] = value.split('\n', 2);
      const extent = source.slice(
        match.range!.start.offset,
        match.range!.end.offset,
      );
      const start = extent.indexOf(first);
      const end = extent.indexOf(second, start + first.length);
      const search = extent.slice(start, end + second.length);

      // the search must name one place, and span a line break
      return first === '' ||
        second === '' ||
        extent.split(first).length !== 2 ||
        extent.split(search).length !== 2
        ? undefined
        : {
            label: `replace code across lines ${JSON.stringify(match.path)}`,
            edits: [
              {
                action: 'replaceText',
                target: match,
                search,
                replacement: 'zz',
              },
            ],
            expect: () => {
              const tree = parse(source).json() as unknown as Tree;
              dropPadding(tree, source);
              reach(tree, match.path).value = value.replace(
                `${first}\n${second}`,
                'zz',
              );

              return tree;
            },
          };
    })
    .filter((batch) => batch !== undefined);
}

describe('fn:patch oracle', () => {
  const fixtures = readdirSync(FIXTURES).map((name) => ({
    name,
    source: readFileSync(new URL(name, FIXTURES), 'utf8'),
  }));

  it.for(
    fixtures.flatMap(({ name, source }) => [
      { name, source },
      { name: `${name} with CRLF`, source: source.replace(/\n/g, '\r\n') },
      { name: `${name} with bare CR`, source: source.replace(/\n/g, '\r') },
    ]),
  )(
    'should accept exactly the requested result of every edit on $name',
    { timeout: TIMEOUT },
    ({ source }) => {
      const matches = select(parse(source), {}).filter(
        ({ path }) => path.length > 0,
      );
      const tree = parse(source).json() as unknown as Tree;
      dropPadding(tree, source);
      const failures = matches.flatMap((match) =>
        OPERATIONS.map((operation) => ({
          operation,
          edit: operation.edit(match, source),
        }))
          .filter(({ edit }) => edit !== undefined)
          .map(({ operation, edit }) =>
            check(source, {
              label: `${operation.name} ${JSON.stringify(match.path)}`,
              edits: [edit!],
              expect: () => expectTree(source, match.path, operation),
              isDocumented: isUnsupported(operation, match, { tree, source }),
            }),
          )
          .filter((failure) => failure !== undefined),
      );

      expect(failures).toEqual([]);
    },
  );

  it.for(
    fixtures.flatMap(({ name, source }) => [
      { name, source },
      { name: `${name} with CRLF`, source: source.replace(/\n/g, '\r\n') },
      { name: `${name} with bare CR`, source: source.replace(/\n/g, '\r') },
    ]),
  )(
    'should accept exactly the requested result of several edits together on $name',
    { timeout: TIMEOUT },
    ({ source }) => {
      const failures = select(parse(source), {})
        .filter(({ node }) => {
          const [first] = getChildren(node as MdcxNode<string>);

          return first !== undefined && getLayout(first) === 'phrasing';
        })
        .flatMap((match) => [
          ...listBatches(source, match),
          ...listRemovalBatches(source, match),
        ])
        .concat(listCodeBatches(source))
        .map((batch) => check(source, batch))
        .filter((failure) => failure !== undefined);

      expect(failures).toEqual([]);
    },
  );
});
