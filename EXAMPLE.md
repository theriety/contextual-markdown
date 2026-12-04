# MDCX examples

[README](README.md) · [Syntax](SYNTAX.md) · [Architecture](ARCHITECTURE.md)

The examples use the public `contextual-markdown` API. Positions are omitted from semantic assertions.

## 1. Parse an application document

```ts
import { parse } from 'contextual-markdown';

const ast = parse(`---
kind: notion
type: page
ref: page-1
tags: [guide, reference]
---
:: common: #section-1
  # Introduction
;; #section-1

This is **important**.`);
```

The root is `type: 'page', kind: 'notion', form: 'document'`. The heading retains `type: 'heading', depth: 1` and recursive phrasing; the ref belongs to that directly annotated heading. The paragraph contains `text`, `strong`, and `text` children. The root namespace does not retag descendants.

## 2. Transform a built node

```ts
import { parse } from 'contextual-markdown';

const ast = parse(':: callout {tone: info}\n  Remember this.', {
  defaultNodeKind: 'notion',
  onNode: (node) => {
    if (node.kind === 'notion' && node.type === 'callout') {
      return { ...node, attributes: { ...node.attributes, reviewed: true } };
    }
    return undefined;
  },
});
```

The resolver/classification step precedes transformations. `onNode` sees a complete built node; returning `undefined` retains it, `null` removes it, and another node replaces it. Source identity and assertions cannot be hidden by removing nodes. Final containment and identity are validated again.

## 3. Recursive inline content

```ts
import { parse } from 'contextual-markdown';

const doc = parse(
  ':claim[Read **carefully** and [the specification](https://spec.commonmark.org/)]#claim-1',
);
const claim = doc.get('claim-1'); // frozen view of the custom inline node
const source = doc.stringify({
  includes: ['type', 'reference', 'attributes'],
});
```

The custom inline claim contains text, strong emphasis, and a link through `children`. A link can contain an image. Image alt remains textual; MDCX annotations inside an image label are rejected because their identity/metadata cannot fit that representation.

## 4. Preserve list grouping and table shape

```mdcx
:: {reviewed: true} #first - First ;;
- Second

| Name | State |
| --- | --- |
:: common: #row | :: common: #cell Alice ;; | Ready | ;;
```

The item annotation identifies the first `listItem`, and the following item stays in the same `list`. The table has a header row followed by the annotated body row; both contain `tableCell` children. An application table with different semantics must use an explicit application construct.

## 5. Preserve unclosed HTML and its annotation closer

```ts
import { parse, stringify } from 'contextual-markdown';

const ast = parse(`:: html:html #styles
<style>
body { color: red }
;; #styles`);
const canonical = stringify(ast, {
  includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
  closingMarkers: 'all',
});
```

Canonical output:

```mdcx
:: html:html #styles
  <style>
  body { color: red }
;; #styles
```

The node is a literal `{ type: 'html', kind: 'html', form: 'block', ref: 'styles', value: '<style>\nbody { color: red }' }`. The aligned `;;` closes the annotation rather than becoming HTML. No closing HTML tag is added. An indented `;;` inside the body stays literal. HTML accepts block annotations only.

## 6. Choose optional closing markers

```ts
import { parse } from 'contextual-markdown';

const doc = parse(':: note #reminder\n  Review the changes.');
for (const closingMarkers of ['all', 'auto', 'none'] as const) {
  const text = doc.stringify({
    closingMarkers,
    includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
  });
  const unchanged = doc.diff(parse(text)).operations.length === 0;
}
```

`auto` is the default and omits closers for single-child blocks. `all` emits optional markers; `none` omits them. The example explicitly includes classifications so the named block remains recoverable under each closing policy.

## 7. Read semantic diff paths

```ts
import { diff, parse } from 'contextual-markdown';

const source = parse(':: common: #title # Draft ;;');
const target = parse(':: common: #title # Published ;;');
const result = diff(source, target);

for (const operation of result.operations) {
  if (operation.type === 'update') {
    console.log(operation.sourcePath, operation.targetPath);
    console.log(operation.from, operation.to);
  }
}
```

The differ keeps `sourceAst` and `targetAst` explicit. Paths refer to the corresponding input snapshot. Anonymous text edits do not require generated refs; persistent identity is `(kind ?? 'common', ref)` when present. The result is not an in-place patch sequence.

## 8. Validate an external AST

```ts
import { Mdcx } from 'contextual-markdown';

const value: unknown = {
  type: 'root',
  children: [
    {
      type: 'paragraph',
      children: [{ type: 'text', value: 'Literal **text**' }],
    },
  ],
};
const doc = Mdcx.fromJson(value); // throws ParseError when the tree is invalid
const copy = doc.json(); // detached, mutable plain tree
```

External trees are checked for complete shape, containment, namespace/identity, supported JSON attributes, cycles, and resource limits. Validation does not invent children or rewrite application classifications. The writer separately rejects valid structural values with no supported source encoding.

## Custom block bodies

Register paired content hooks with both public entrypoints. This notice adapter recognizes a body prefix while delegating rich text to MDCX. The package writes its enclosing annotation and handles omission centrally.

```ts
import { parse, stringify } from 'contextual-markdown';
import type { Adapter, CustomBlock } from 'contextual-markdown';

const notice: Adapter<CustomBlock<string>> = {
  kind: 'custom',
  custom: {
    parse(body, context) {
      if (!body.startsWith('NOTICE: ')) return null;
      return {
        kind: 'custom',
        type: 'notice',
        form: 'block',
        children: [
          {
            type: 'paragraph',
            children: context.parseInline(body.slice(8)),
          },
        ],
      };
    },
    stringify(node, context) {
      const paragraph = node.children[0];
      if (
        paragraph === undefined ||
        paragraph.kind !== undefined ||
        paragraph.type !== 'paragraph'
      ) {
        return null;
      }
      return `NOTICE: ${context.stringifyInline(paragraph.children)}`;
    },
  },
};

const adapters = { notice };
const ast = parse(':: custom:notice #notice\n  NOTICE: **Read this**\n;;', {
  adapters,
});
const annotated = stringify(ast, { adapters });
const markdown = stringify(ast, { adapters, includes: [] });
```

`annotated` retains the `notice` reference and enclosing controls. `markdown` retains `NOTICE: **Read this**` without those controls. A `null` result falls back to native handling. For containers, use `context.parseBlocks` and `context.stringifyBlocks`; use `defaultParse` or `defaultStringify` to bypass the current hook while keeping descendant adapters active. Custom body parsing differs from the post-construction `onNode` transformation in the earlier example.
