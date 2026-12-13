<div align="center">

<img src="./logo.svg" alt="MDCX logo" width="220" />

# contextual-markdown

[![npm](https://img.shields.io/npm/v/contextual-markdown?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/contextual-markdown)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.10-339933?style=flat-square&logo=nodedotjs&logoColor=white)](./package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-typed-3178C6?style=flat-square&logo=typescript&logoColor=white)](./src/index.ts)

**Give Markdown context** — application-defined identity, structured annotations, and block-level semantic diffs for TypeScript.

_Parse, transform, and stringify human- and LLM-readable prose through an application-level AST._

</div>

<br/>
<div align="center">

👀 [At a Glance](#-at-a-glance)&emsp;&emsp;•&emsp;&emsp;💡 [Core Concept](#-core-concept)&emsp;&emsp;•&emsp;&emsp;📋 [Supported Syntax](#-supported-syntax)&emsp;&emsp;•&emsp;&emsp;📖 [Usage](#-usage)&emsp;&emsp;•&emsp;&emsp;📚 [API Reference](#-api-reference)

</div>
<br/>

---

## 👀 At a Glance

MDCX is Markdown with annotations. A `::` header line gives the block under it a namespace, a type, attributes and a stable reference. An inline construct such as `:notion:person[Alice]` does the same for a phrase. Everything else is plain Markdown.

```mdcx
---
kind: notion
type: page
ref: roadmap
---
# Roadmap

:: notion:callout {tone: info} #status
  Shipping **v1** this week with :notion:person[Alice]{role: lead}#alice
;; #status

:: notion: {reviewed: true} #goals
  - Stable references
  - Semantic diffs
;; #goals
```

- The front matter makes the whole document a `notion` `page` with the reference `roadmap`.
- `:: notion:callout {tone: info} #status` declares a `callout` block in the `notion` namespace, with the attribute `tone: info` and the reference `status`. Its body is indented by two spaces, and `;; #status` closes it.
- `:notion:person[Alice]{role: lead}#alice` is an inline construct. An inline reference stays attached to the construct with no space.
- `:: notion: {reviewed: true} #goals` gives only a namespace, so it annotates the ordinary list beneath it rather than wrapping it in a new node.

---

## ⚡ Quick Start

Requires Node.js 22.10 or later.

```bash
npm install contextual-markdown
# or
pnpm add contextual-markdown
# or
yarn add contextual-markdown
```

Each example reads the roadmap document above from `roadmap.mdcx`.

### Find a node by its reference

```ts
import { readFileSync } from 'node:fs';
import { parse } from 'contextual-markdown';

const source = readFileSync('roadmap.mdcx', 'utf8');
const doc = parse(source);

doc.get('status'); // { type: 'callout', kind: 'notion', form: 'block', ref: 'status', attributes: { tone: 'info' }, ... }
doc.get('alice')?.attributes; // { role: 'lead' }
doc.get('goals')?.type; // 'list'
```

### Compare two versions

```ts
import { readFileSync } from 'node:fs';
import { diff, parse } from 'contextual-markdown';

const source = readFileSync('roadmap.mdcx', 'utf8');
const before = parse(source);
const after = parse(source.replace('{tone: info}', '{tone: warning}'));
const { operations, summary } = diff(before, after);

summary; // { inserts: 0, deletes: 0, updates: 1, moves: 0 }
operations[0]?.identity; // ['notion', 'status']
```

The differ matches nodes by their references, so an edited or moved block is reported against the same identity. Parsing and stringifying never generate references.

### Write it back

```ts
import { readFileSync } from 'node:fs';
import { parse } from 'contextual-markdown';

const doc = parse(readFileSync('roadmap.mdcx', 'utf8'));

doc.stringify({
  includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
}); // MDCX that parses back to the same document
doc.stringify({ includes: [] }); // plain Markdown, with every annotation removed
```

A plain `doc.stringify()` leaves `type` out of `includes`. It keeps references and attributes but drops types such as `notion:callout`, so its output does not parse back to the same document.

The plain Markdown output is:

```markdown
# Roadmap

Shipping **v1** this week with Alice

- Stable references
- Semantic diffs
```

More examples follow under [Usage](#-usage) and in [the worked examples](EXAMPLE.md).

> **Compatibility:** MDCX uses an **MDCX AST with an mdast-compatible Markdown foundation** and its own lexer, parser, stringifier, and differ. Native Markdown follows mdast structures. Application-classified nodes and documents require MDCX types and validation. The offline [CommonMark harness](spec/commonmark/conformance.spec.ts) targets version **0.31.2**, with all **652 official examples** and separate canonical round-trip tests for MDCX and CommonMark output. Run the report command below for results from the current source.

---

## ✨ Why MDCX?

### 😩 The Problem

Markdown describes readable content. Applications also need stable document-node identity, typed metadata, editable structure, and meaningful changes between snapshots.

### 💡 The Solution

MDCX adds explicit namespaces, construct classifications, references, and JSON-compatible attributes around a Markdown foundation. The processor implements syntax locally; YAML is its only runtime dependency.

Ordinary headings, lists, links, code, and other Markdown nodes retain their standard shape. Applications can classify those shapes or introduce named block and inline constructs. All processing uses the same semantic tree.

---

## 🚀 Key Features

| Feature                       | What it provides                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------- |
| **Markdown foundation**       | Standard mdast fields and recursive phrasing, including linked images            |
| **Application structure**     | Namespace `kind`, classification `type`, and explicit application `form`         |
| **Typed attributes**          | Bounded YAML 1.2 Core mappings containing JSON-compatible values                 |
| **Stable identity**           | Optional `(kind ?? 'common', ref)` identity across edits and moves               |
| **Native syntax processing**  | Container, fence, bracket, delimiter, and mapping states with original positions |
| **Canonical output**          | Resolved selectors, collision-safe delimiters, and configurable optional closers |
| **Semantic differencing**     | Insert, delete, update, and move operations with snapshot-specific paths         |
| **Validated transformations** | Bottom-up `onNode` hooks with validation before and after transformation         |

---

## 💡 Core Concept

### One semantic tree

`type` classifies a construct; `kind` is its namespace. Omitted `kind` means `common`. Native Markdown has no `form`; application nodes require `document`, `block`, or `inline`.

```ts
import type { MdcxRoot } from 'contextual-markdown';

const document: MdcxRoot<'notion'> = {
  type: 'page',
  kind: 'notion',
  form: 'document',
  ref: 'page-1',
  children: [
    {
      type: 'heading',
      depth: 2,
      children: [{ type: 'text', value: 'Introduction' }],
    },
    {
      type: 'callout',
      kind: 'notion',
      form: 'block',
      attributes: { tone: 'info' },
      children: [
        {
          type: 'paragraph',
          children: [{ type: 'text', value: 'Remember this.' }],
        },
      ],
    },
  ],
};
```

A heading contains phrasing through `children`; a block container contains flow nodes such as paragraphs. Literals use `value`. Images use textual `alt`. Structural traversal visits only `children`; `attributes.children` is ordinary JSON data.

A Markdown-shaped application heading retains `depth` and phrasing children. A named application construct may also be called `heading`; its full shape determines whether native heading semantics apply. Check that `kind` is absent or `common` before reading native-only fields.

### Identity

A `ref` identifies one document-node occurrence within its namespace. It is optional, case-sensitive, and never synthesized. Duplicate `(kind, ref)` declarations are rejected across the complete document, including inline descendants and the root. Changing classification or form keeps identity; changing namespace changes identity. `doc.get(ref, kind?)` looks a node up by this identity.

### Annotation syntax

Selectors are namespace-first: `kind:type`.

```mdcx
:: notion:callout {tone: info} #intro
  Read :notion:status[Ready]{ok: true}#readiness.
;; #intro
```

Named blocks own exactly two spaces of body indentation. Dedent or EOF ends their body; an aligned `;;` is optional. Its optional reference asserts the local owner and cannot assign identity or find a matching ancestor.

Namespace-only annotations infer a complete Markdown target directly:

```mdcx
:: notion: {reviewed: true} #heading
  ## Introduction
;; #heading
```

One-line annotations require their terminating delimiter:

```mdcx
:: notion: #heading ## Introduction ;;
```

HTML accepts block annotations only. Its MDCX contextual namespace default is `html`:

```mdcx
:: html:html #styles
  <style>
  body { color: red }
;; #styles
```

The aligned closer bounds the annotation even though `<style>` is unclosed. It is excluded from the HTML `value`. An indented `;;` within the body remains literal HTML. See [HTML boundaries](SYNTAX.md#html-blocks) for the unindented input form and examples.

---

## 📋 Supported Syntax

| Content                 | Canonical shape                                                              |
| ----------------------- | ---------------------------------------------------------------------------- |
| Paragraphs and headings | `paragraph.children`; `heading.depth` and phrasing `children`                |
| Quotes and lists        | `blockquote`; `list` → `listItem`, including multiple child blocks           |
| Formatting              | Recursive `emphasis`, `strong`, and GFM `delete`                             |
| Code                    | Literal `inlineCode.value`; `code.value`, `lang`, and `meta`                 |
| Links and images        | `link` with phrasing children; `image` with textual `alt`                    |
| References              | `linkReference`, `imageReference`, and `definition` association fields       |
| Breaks and HTML         | `break`, `thematicBreak`, literal `html`                                     |
| GFM task items          | `listItem.checked`, distinct from an ordinary list item                      |
| GFM tables              | `table.children` → `tableRow.children` → `tableCell.children`; `table.align` |
| Display math            | Whole-line `$$value$$` → literal `math.value`                                |
| Application constructs  | Namespace `kind`, classification `type`, explicit `form`, attributes, refs   |
| Document metadata       | Front matter mapped directly to root fields and attributes                   |

`__text__` is strong emphasis. Underline can be a named inline construct such as `:underline[text]`. Application layouts, columns, rich captions, and nonstandard tables use explicit application constructs.

The `commonmark` profile disables MDCX and supported extension syntax. Its writer rejects trees that require application metadata, GFM features, or math. The [syntax reference](SYNTAX.md) documents grammar boundaries; the [architecture guide](ARCHITECTURE.md) documents structural compatibility and representability limits.

---

## 📐 Architecture

Original-source scanning feeds container and inline recognition, then AST construction and semantic validation. Stringification and differencing consume that same tree. Shared recognition supports read-only syntax projections without creating a second canonical AST.

See [Architecture Guide](ARCHITECTURE.md) for ownership, source positions, normalization, pinned structural specifications, and verification.

---

## 📖 Usage

### Example: Resolve application namespaces

```ts
import { parse } from 'contextual-markdown';

const ast = parse(':: callout\n  Remember this.', {
  defaultNodeKind: 'notion',
  resolveNodeKind: ({ type, attributes }) => {
    if (type === 'issue' && attributes.provider === 'github') return 'github';
    return undefined;
  },
});
```

Resolution is explicit selector → resolver → configured default → contextual fallback. Fallback is `common` for inferred Markdown, `custom` for named constructs, and `html` for raw block HTML in MDCX. Ordinary block and structural nodes participate; unannotated phrasing stays native. Resolver input includes `type`, `form`, `ref`, deeply read-only attributes, and `defaultNodeKind`.

An explicit selector bypasses the resolver. Invalid defaults/results and resolver exceptions fail with diagnostics. Document and parent namespaces never supply child defaults. Canonical output writes resolved namespaces, including `common`, so another parser configuration cannot silently reclassify the output.

### Example: Document metadata and transformation

```ts
import { parse } from 'contextual-markdown';

const doc = parse('---\nkind: notion\ntype: page\nref: page-1\n---\n# Draft', {
  document: { attributes: { owner: 'editor' } },
  onNode: (node) => {
    if (
      node.kind === undefined &&
      node.type === 'text' &&
      node.value === 'Draft'
    ) {
      return { ...node, value: 'Published' };
    }
    return undefined;
  },
});
```

Front-matter `kind`, `type`, and `ref` map to root fields; other keys become attributes. Application roots receive `form: 'document'`. `document` options fill missing fields; explicit source values win, with per-key attribute precedence.

`onNode` runs bottom-up after source validation: `undefined` retains, `null` removes, and a node replaces the current node. The transformed tree must still satisfy containment, identity, and resource limits.

### Example: Canonical output and semantic comparison

```ts
import { parse } from 'contextual-markdown';

const doc = parse(':: note #reminder\n  **Review** the changes.');
const includes = [
  'meta',
  'type',
  'reference',
  'attributes',
  'closing',
] as const;
const canonical = doc.stringify({ includes: [...includes] }); // auto closers by default
const withoutOptionalClosers = doc.stringify({
  includes: [...includes],
  closingMarkers: 'none',
});
const sameSemantics = doc.diff(parse(canonical)).operations.length === 0;
```

`auto` is the default and omits closers for single-child blocks. `all` requests every optional closer and `none` omits them; the inclusion list must contain `closing` for optional closers to appear. Source spelling may canonicalize. The example explicitly includes `type` to preserve the named block classification.

### Example: Validate a document against a schema

```ts
import { parse, ValidationError } from 'contextual-markdown';
import { z } from 'zod'; // or any Standard Schema validator

const source =
  '---\nkind: acme\ntype: page\nref: home\ntitle: Home\n---\n:: acme:card {tone: info}\n  Hello';

try {
  const page = parse(source).validate({
    root: 'acme:page',
    nodes: {
      'acme:page': {
        ref: true,
        attributes: { title: z.string() },
        children: [{ node: 'acme:card', min: 1 }],
      },
      'acme:card': { attributes: { tone: z.enum(['info', 'warn']) } },
    },
  });
  const root = page.json(); // root.attributes.title: string; root.children: acme cards
} catch (error) {
  if (error instanceof ValidationError) console.log(error.issues);
}
```

`validate` throws `ValidationError` listing every issue, or returns the same document typed with the shape the schema proves for its root.

See [worked examples](EXAMPLE.md) for recursive inline content, HTML, tables, and diff paths.

---

## 📚 API Reference

### Processing

| Export                           | Contract                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `parse(source, options?)`        | Build and validate a complete document; returns an immutable `Mdcx`                    |
| `stringify(doc, options?)`       | Serialize an `Mdcx` or a plain validated, representable tree deterministically         |
| `diff(source, target)`           | Compare `Mdcx` or plain snapshots without mutating them or generating refs             |
| `select(doc, query)`             | Pick nodes from an `Mdcx` or plain tree by node-level criteria; see below              |
| `search(docs, query, options?)`  | Find nodes in one or more documents and return them as an MDCX hits document           |
| `patch(source, edits, options?)` | Edit MDCX source by node, keeping every byte outside the edited spans; see below       |
| `hash(input)`                    | Hash one document, block, or inline node's canonical content as `mdcx-c1:sha256:<hex>` |

`hash(input)` accepts an `Mdcx`, a plain tree, or a node read with `doc.get(ref)`. It digests the same semantic projection `diff` compares, so the result ignores source positions, formatting that `stringify` normalizes, attribute key order, and the node's place in its parent; it changes when the node's type, namespace, reference, attributes, text, or children change. The `mdcx-c1` prefix names the normalizer version: a value with another prefix was produced by a different canonical form and must not be compared. It throws `ParseError` (`MDCX_AST_INVALID`) for a value that is not a valid node.

`ParseOptions<A>` contains `profile`, `mode`, `onDiagnostic`, `defaultNodeKind`, `resolveNodeKind`, `document`, `onNode`, and `adapters`. Strict mode is the default. Recovery requires an `onDiagnostic` callback and reports authorized repairs; it does not make invalid structure an unqualified successful parse.

`StringifyOptions` contains `profile`, `closingMarkers`, `includes`, `defaultNodeKind`, `omit`, and `adapters`.

```ts
includes?: Array<'meta' | 'type' | 'reference' | 'attributes' | 'closing'>
```

The default is `['meta', 'reference', 'attributes', 'closing']`. `meta` controls the whole document front matter, including root classification, reference, and attributes; `type` controls block/inline kind and type selectors; `reference` controls occurrence references; `attributes` controls nonredundant attributes; `closing` permits optional closing markers. `includes: []` emits Markdown without front matter or annotations. Excluded classifications are never silently reintroduced: include `type` when the body and registered recognizers cannot recover the required classification. Serialization uses the same recursive writer for every selection.

`defaultNodeKind` names the kind a reader assigns unannotated nodes, as the parse option of the same name does. With `type` included, the writer then leaves out every kind that reader assigns back (that kind for blocks and annotated phrasing, `common` for unannotated phrasing), writing an application type alone (`::note`, `:tag[...]`) and nothing for a type the Markdown body shows, and writes the others in full; without it, every classification is written. Pass the value the reader will parse with, or the kinds will not round-trip.

```ts
// an agent reads with defaultNodeKind 'common', so `common:` selectors are noise
doc.stringify({ includes: ['type', 'attributes'], defaultNodeKind: 'common' });
```

Text is escaped only where a character would otherwise open syntax, and soft line breaks in a paragraph are written as line breaks.

```ts
omit?: OmitRule | readonly OmitRule[]
// OmitRule = OmitMatcher | OmitPredicate
// OmitMatcher = NodeQuery & { attribute?: string | readonly string[]; unwrap?: true }
// OmitPredicate = (target: { node, path } | { node, path, attribute: { name, value } }) => boolean | 'unwrap'
```

`omit` leaves chosen nodes and attributes out of the written text without changing the tree. A matcher is a `select` query: every field it gives must hold, and a list of rules leaves out whatever any one rule matches. With `attribute`, it leaves those attributes out of the nodes it selects; with `unwrap`, it keeps their content and leaves out only their annotations, so `:mdcx:mark[lease]{…}` is written `lease`; with neither, the nodes go with everything inside them. A predicate is asked at most once per node it still writes, then once per attribute `includes` would write: `attributes` for nodes, and `meta` for the root's front matter keys. It returns `true` to leave the node or attribute out, `false` to keep it, or `'unwrap'` for a node; any other answer throws a `TypeError`. The document root is never left out, only its attributes. A table cell or header row that goes is written empty, so the table keeps its columns; any other node left without content goes too, and a reference whose definition goes is written as its content. A node whose written attributes all go, and that carries no other selected metadata, gets no annotation, as under `includes` without `attributes`. A malformed rule throws a `TypeError`; an error a predicate throws passes through unchanged. Like excluded `includes`, what `omit` leaves out does not round-trip.

```ts
// search hits for an agent: column numbers are noise
hits.stringify({ includes, omit: { attribute: 'col' } });

// every state note, and T9's draft attribute
doc.stringify({
  omit: [{ node: 'state:note' }, { ref: 'T9', attribute: 'draft' }],
});
```

### Selecting nodes

`select(doc, query)` returns `NodeMatch<A>[]`: one `{ node, path, range, references }` per matching node occurrence, unique and in document order. `node` is a read-only view, `path` alternates `children` and indexes like validation and diff paths, and `range` is the node's original source extent; the `range` key is omitted for nodes built without positions. Block nodes, inline annotations, and the document root are matched alike; a block's range spans its `::` header through its closer, and an inline annotation's range spans `:kind:type[...]{...}#ref`. Line numbers are never a criterion. `references` lists the refs the node points at, as `{ ref, document?, via, attribute? }`: first those its attributes hold (`via: 'attribute'`), then the links in a paragraph's, heading's, or table cell's own text (`via: 'link'`). An attribute string counts when it is a ref the document carries, `#ref`, or `file.mdcx#ref`; a link counts when its URL is `#ref` or `file.mdcx#ref`, not a URL with a scheme. `document` is the part before `#`, absent for the same document.

Every `NodeQuery` field given must hold. A malformed query, such as an unknown field, an unqualified selector, or a condition with no or several operators, throws `TypeError`.

| Field      | Matches                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node`     | Any of one or more `kind:type` selectors, as in schemas (`state:task`, `common:heading`, `acme:*`)                                                                              |
| `ref`      | Any of one or more references, in every namespace; add `node` to narrow to one                                                                                                  |
| `span`     | `{ from, to }`: the run of siblings from one referenced node through another, resolved among nodes matching `node` when it is given                                             |
| `where`    | Per attribute: a scalar for equality, a function of the value, or exactly one of `{ equals }`, `{ in: [...] }`, `{ includes }`, `{ matches }`, `{ exists: boolean }`, `{ not }` |
| `text`     | Blocks whose own text holds a pattern: a string, a `RegExp`, a list of either, or `{ pattern, ignoreCase?, wholeWord? }`                                                        |
| `refersTo` | Nodes whose `references` include a ref, or any of a list; `{ ref, document?, attributes? }` also requires the ref's document and names the attributes to read as refs           |
| `section`  | A heading and the siblings it owns: `'Tasks'` at any level, a heading path `{ path: ['Plan', 'Tasks'] }`, or a list of either                                                   |
| `row`      | Native table rows whose first cell's text is any of the given values                                                                                                            |
| `within`   | Nodes matching a nested query, or descending from one                                                                                                                           |
| `axis`     | Returns the `parent`, `children`, or `siblings` of each match instead, or a list of these merged in document order                                                              |

- `equals` and `in` compare JSON values deeply, ignoring key order; `includes` holds when an array attribute contains an equal element. An absent attribute equals nothing, not even `null`, and satisfies every `not`.
- A span is a sibling run, so its source extent is one contiguous slice. It throws `RangeError` when an end's reference is carried by several candidate nodes, when the ends are not siblings, or when the end precedes the start; a missing end matches nothing.
- A heading path is an unbroken chain: each heading must directly enclose the next, so a path cannot skip a level. It may start at any level, and it reaches headings inside blocks that a section owns.
- `siblings` excludes only the node it was taken from, so other matches among those siblings are returned.
- A block's own text is a paragraph's, heading's, or table cell's text, code spans and inline math included, with a hard break read as a line break; a code or math block's own text is its value. Link URLs and annotation syntax are never text, and a nested block's text belongs to that block, not its container.
- A string pattern ignores case unless `ignoreCase: false`, and a run of whitespace in it matches any run of whitespace, line breaks included. A `RegExp` keeps its flags unless `ignoreCase` is given. `wholeWord` requires a letter, digit, or `_` on neither side; for a `RegExp` without the `u` or `v` flag, letters and digits are ASCII only.
- `{ matches }` takes a text pattern and holds when any string of the attribute value, or of its array elements, holds it. A function is called with the value, or `undefined` for an absent attribute.
- `refersTo` with `attributes` reads every string of those attributes as a ref, `#ref`, or `file.mdcx#ref`, whether the document carries it or not; without it, every attribute is read and only refs the document carries count.

```ts
select(doc, { node: 'state:task', where: { status: { not: 'done' } } });
select(doc, { within: { section: 'Tasks' }, where: { role: 'lead' } }); // inline annotations too
select(doc, { where: { evidence: { includes: '#ev-contract-tests' } } });
select(doc, { span: { from: 'event-1', to: 'event-9' } });
```

`doc.select(query)` is the same as `select(doc, query)`.

### Searching

`search(documents, query, options?)` finds nodes and writes them as one MDCX document an agent can read instead of the sources. `documents` is one `Mdcx` or plain tree, or a list of `{ uri, document }` with distinct, nonempty `uri`s; `query` is a `NodeQuery` or a predicate asked about every node's `NodeMatch`, `references` included. Nothing is modified.

The result's front matter is `{ kind: mdcx, type: hits, count, shown, query }`: `count` counts every hit after the cursor, `shown` how many are written, and `query` repeats the query with patterns written as `/source/flags` and functions left out (no `query` for a predicate). Each hit is one `mdcx:hit` block, in document order, a node's attribute hits before its block hit:

| Attribute  | Holds                                                                        |
| ---------- | ---------------------------------------------------------------------------- |
| `document` | The `uri` of the document, when several were given                           |
| `line`     | The line the hit's node starts on, absent for a tree built without positions |
| `path`     | The child indexes from the root to that node                                 |
| `source`   | The nearest ref on the node at `path` or above it, else that node's position |
| `field`    | The attribute a `matches` condition or an attribute reference was found in   |
| `cell`     | `[row, column]` of a table cell, the header row being `0`                    |

- A hit copies the block it found, without source positions. An inline node is found in the paragraph, heading, or cell holding it, and several in one block give one hit. A table cell is copied as a paragraph, a list item inside its list, and a table row inside its table; an empty cell and the document root are copied as nothing. A ref an earlier hit in the result already wrote, in the same namespace, is left out of later copies, so the result stays a valid document when one hit holds another or documents share refs.
- With `text`, every occurrence in a copied paragraph, heading, or cell is wrapped in `:mdcx:mark[…]{ term, line, col }`: `term` is the index of the pattern among those given, and `line` and `col` locate the occurrence in the source when it can be known (`col` only where the text is written as is, without escapes or line breaks). A code span is marked whole, with its `line` when it sits on one line and no `col`. An occurrence across inline nodes is marked in each piece. A code or math block hit is copied unmarked.
- An attribute match gives a hit naming the attribute in `field`: a `matches` hit holds the attribute's strings, joined by `, `, as a marked paragraph; a `refersTo` hit through an attribute holds nothing. A reference in a link gives a hit for its block. With `axis`, the neighbours are copied whole and name no field.
- A position names a node that carries no ref: `/` followed by the child indexes of `path`, such as `/3/1`, and `/` for the root. An attribute is named by its node's ref or position, `/`, and its name: `T1/owner`, `/3/1/owner`, and `//currentTask` (or `/currentTask`) for front matter. A `#` splits off a document only where the text before it is a searched `uri`, so an attribute name may hold `#`. A cursor that reads several ways, such as `/3/1` (node `/3/1`, or attribute `1` of node `/3`), must name exactly one place; give such a node a ref to name it.
- `options.limit` writes at most that many hits, `0` writing none. `options.cursor` names where the next page starts, by ref or position, alone, after `#`, or as `uri#…` among several documents: after a node and everything inside it, or after an attribute's hit (after the node's own hits when that attribute has none). Passing the last hit's `source` continues past the node it names; to resume right after the last hit, pass its position, with `/field` for a field hit. A limit that is not a whole number throws `RangeError`, as does a cursor naming no node or attribute, or several places (name the document as `uri#…` when documents share a ref or position); malformed documents, queries, and options throw `TypeError`.

Write the result with `type` and `defaultNodeKind: 'common'`, the mode a reader using default options reads back:

```ts
const hits = search(
  [
    { uri: 'state.mdcx', document: state },
    { uri: 'journal.mdcx', document: journal },
  ],
  { text: 'lease', within: { node: ['state:task', 'state:entry'] } },
  { limit: 2 },
);

stringify(hits, {
  includes: ['meta', 'type', 'reference', 'attributes'],
  defaultNodeKind: 'common',
});
// ---
// { kind: mdcx, type: hits, count: 4, query: { text: lease, within: { node: [ state:task, state:entry ] } }, shown: 2 }
// ---
//
// :: mdcx:hit { document: state.mdcx, line: 14, path: [ 2, 1 ], source: T1 }
//   The :mdcx:mark[lease]{ col: 7, line: 14, term: 0 } must be held before writing.
//
// :: mdcx:hit { document: state.mdcx, line: 16, path: [ 2, 2 ], source: T1 }
//   Free it after the :mdcx:mark[`lease`]{ line: 16, term: 0 } check passes.
```

### Patching source

`patch(source, edits, options?)` applies a batch of edits to MDCX source and returns `{ source, document }`. Unlike `stringify`, it rewrites only the spans the edits name: comments, quoting, spacing, and every other byte stay as written. Edits name their target by a `NodeMatch` from `select` or by a `NodeQuery`; a query must name one contiguous run of siblings.

| Edit                                                     | Effect                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ action: 'replace', target, content }`                 | Replace the target nodes with `content`                                                                                                                                                                                                                                                                                                                               |
| `{ action: 'remove', target }`                           | Remove the target nodes with the blank lines that separated them, or an inline node with the spaces it leaves at an edge and its whole line when nothing else is on it; removing every item of a list removes the list, removing a list item's first block moves the next block onto the marker's line, and removing a blockquote's only block leaves a bare `>` line |
| `{ action: 'insert', target, position, content }`        | Insert `content` `before` or `after` the target, or as its `first` or `last` child                                                                                                                                                                                                                                                                                    |
| `{ action: 'setAttribute', target, key, value }`         | Set one attribute in place, adding an annotation when the node has none                                                                                                                                                                                                                                                                                               |
| `{ action: 'deleteAttribute', target, key }`             | Delete one attribute; an emptied mapping is dropped when the annotation keeps a selector or reference, and stays as `{}` otherwise                                                                                                                                                                                                                                    |
| `{ action: 'replaceText', target, search, replacement }` | Replace the one occurrence of `search` in the target's content, never in its annotation or a code block's fences and info string                                                                                                                                                                                                                                      |

`content` is MDCX source text, a node, or a nonempty array of nodes; blank text and an empty array throw `TypeError`. Nodes are written in the plain form of their place: a list item takes the marker of its neighbour and the blank line between its neighbours, a list or emphasis written beside one with the same bullet or delimiter takes another (`+`, `)` or `_`) so the two stay apart, a row or cell keeps the table's pipes, and every inserted line, including each new line of a `replaceText` replacement, keeps the blockquote markers and indentation of its place. Every edit is planned against the original source, and the splices are applied from the end of the source backwards. Removals of one parent's children that touch, that only spaces on one line separate, or that are alone on consecutive lines are removed as one run. Content inserted beside a removed inline node takes its place between the spaces it had; a block inserted after the paragraph, item or blockquote a removed line ends keeps its place; and a `replaceText` over the spaces a removal takes keeps the removal from taking them, losing its own spaces towards the removal only at a line's edge. Source text content is written as given. The patched source is parsed again and checked against the edits by position: each parent an edit changes must hold its kept children in order, each unchanged unless edited within, with inserted nodes equal to the content, source text forming exactly one block (or any inline run), inline text reading as before with only the inserted text added, and each edited node keeping its type with the requested attributes. `options` takes the strict `parse` options and an optional `schema` the result must satisfy.

```ts
const [card] = select(parse(source), { ref: 'card-a' });

patch(source, [
  { action: 'setAttribute', target: card, key: 'status', value: 'done' },
  { action: 'remove', target: { ref: 'card-b' } },
]);
```

A match carries the node it matched: if the source changed since `select`, the edit throws `stale` instead of editing another node. A malformed edit throws `TypeError`. An attribute value must be JSON: finite numbers with safe integers, strings, booleans, `null`, arrays, and plain objects. A refused edit throws `PatchError`, with `edit` set to the position of the failing edit when one edit is at fault:

| `code`           | Meaning                                                                                                                                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stale`          | A `select` match no longer names the node it matched                                                                                                                                                                                                                                                                             |
| `overlap`        | Two edits touch overlapping source, or insert at one offset; removing a node and a node inside it overlaps                                                                                                                                                                                                                       |
| `no-match`       | A target query or searched text matches nothing                                                                                                                                                                                                                                                                                  |
| `ambiguous`      | A target or edit names more than one place where it needs one, including one attribute changed or node removed twice                                                                                                                                                                                                             |
| `unsupported`    | The edit cannot be written in place, such as removing a table's header row or cell, editing a cell GFM added to pad a short row, removing the only node of inline content, or annotating an indented code block; content `stringify` cannot write is refused this way too                                                        |
| `invalid-result` | The patched source parses to something other than the requested edits, such as a `replaceText` line break in an ATX heading or a table cell, a removal of the spaces that kept two emphases or code spans apart, source text that joins its neighbour, or an emptied list item whose bare marker reads as part of the line above |

### Custom block adapters

`Adapter<Node>` exports an optional paired `custom.parse(body, context)` and `custom.stringify(node, context)` contract. Register the same `AdapterRegistry` through the `adapters` option of `parse` and `stringify`. Registry keys select semantic block types; an adapter’s optional `kind` restricts namespace dispatch. Explicitly typed blocks select their registration; untyped block content tries recognizers in registry order. Returning `null` on an untyped nonmatch tries the next adapter, then default package handling. Put specific recognizers before generic fallbacks.

Hooks own block bodies. MDCX owns annotation openers and closers, identity, nesting, validation, and annotation omission. Hooks must not emit their own enclosing delimiters. They return native MDCX nodes and use the existing recursive parser and writer; no second AST or renderer is involved.

`ParseAdapterContext` supplies `type`, `kind`, `ref`, immutable `attributes`, `parseBlocks`, `parseInline`, and `defaultParse`. `StringifyAdapterContext` supplies `stringifyBlock`, `stringifyBlocks`, `stringifyInline`, and `defaultStringify`. Recursive helpers inherit registration and options. Default helpers bypass the current hook at the current body while preserving descendant hooks. Use these helpers for Markdown content so links, escaping, rich text, and literal code retain package behavior. Helpers retain original source coordinates when given the unchanged block body. Nodes parsed from a transformed fragment omit source ranges because those positions cannot be mapped reliably to the original document.

`includes` applies centrally to custom and default output through the same writer. Custom inference uses the existing hook pair; no separate inference API is required. A recognizer should return `null` unless the complete body matches its signature. Custom adapters do not change the strict CommonMark profile. The `onNode` option remains a separate semantic transformation hook after source construction; it is not a body recognizer.

### Document object

`parse()` returns an `Mdcx<A>`: an immutable wrapper around one validated, deeply frozen tree. The tree is never exposed directly.

| Member                    | Contract                                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `new Mdcx(tree)`          | Validate a plain tree and keep a detached, frozen copy                                                                     |
| `Mdcx.fromJson(value)`    | Validate an unknown JSON value (such as `JSON.parse` output) and wrap it                                                   |
| `doc.json()`              | Return a detached, mutable plain-object copy of the tree (`MdcxRoot<A>`)                                                   |
| `doc.toJSON()`            | Same as `json()`, so `JSON.stringify(doc)` emits the tree                                                                  |
| `doc.get(ref, kind?)`     | Return a frozen read-only view of the root, block, or inline node with that `ref`, or `undefined`                          |
| `doc.stringify(options?)` | Same as `stringify(doc, options)`; `String(doc)` uses the default options                                                  |
| `doc.diff(target)`        | Same as `diff(doc, target)`                                                                                                |
| `doc.select(query)`       | Same as `select(doc, query)`                                                                                               |
| `doc.validate(schema)`    | Check the tree against a content-model schema; throws `ValidationError`, or returns the same document with a narrower type |

`get(ref)` without a `kind` searches every namespace and throws a `RangeError` when more than one namespace uses that `ref`; pass `kind` (`'common'` for native nodes) to choose one. Edit a document by changing the `json()` copy and wrapping it again with `new Mdcx(edited)`.

### Types and diagnostics

Public types include native Markdown interfaces, `JsonValue`, `Attributes`, immutable attribute types, `SourcePosition`, `SourceRange`, `MdcxNode<A>`, `MdcxRoot<A>`, `MdcxFlowContent<A>`, `MdcxPhrasingContent<A>`, application shapes/roots/custom forms, namespace types, and `NodePath`. Recursive namespace literals propagate through trees; parsed open namespaces carry runtime validation. See [AST declarations](src/types/ast.ts) for the complete type surface.

`Diff` exposes `sourceAst`, `targetAst`, `operations`, and `summary`. Operations are `insert`, `delete`, `update`, or `move`, with `targetPath`, `sourcePath`, or both, and optional persistent `identity`. Paths alternate `children` and numeric indexes. They refer to immutable input snapshots, not successive steps of an in-place patch. See [diff declarations](src/types/diff.ts).

`ParseError`, `ParseErrorCode`, `ParseDiagnostic`, `PatchError`, `PatchErrorCode`, `StringifyError`, and `ValidationError` (with `ValidationErrorCode` and `ValidationIssue`) expose intentional processing failures. Schema types (`MdcxSchema`, `NodeRule`, `NodeSelector`, `ChildPattern`, `StandardSchemaV1`, `ValidatedRoot`) are documented in [Schema validation](ARCHITECTURE.md#schema-validation). Parse errors include an original source position where available; recovery diagnostics and nodes include source ranges. Positions use UTF-16 offsets and one-based lines and columns. Ranges are end-exclusive. Attributes and front matter have UTF-8 byte limits.

### Verification

```bash
pnpm test
pnpm test:commonmark:report
pnpm test:coverage
pnpm typecheck
pnpm lint
pnpm build
```

The CommonMark report is generated from executed tests in `.cache/commonmark`. Fixture provenance and licenses are vendored under `spec/commonmark`. The behavior registry distinguishes executable evidence from obligations still needing coverage; the official rendered examples alone do not prove semantic round trips or application contracts.

---

## 📦 Related Packages

- [`yaml`](https://github.com/eemeli/yaml): YAML 1.2 parsing for the restricted annotation and front-matter profiles. No Markdown processing package is used at runtime or as a test parser oracle.

---
