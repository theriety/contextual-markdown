# Architecture Guide

[← README](README.md) · [Syntax](SYNTAX.md) · [Examples](EXAMPLE.md)

## 📖 Overview

MDCX is a native TypeScript document processor for Node.js 22.10 and later. Its model is an **MDCX AST with an mdast-compatible Markdown foundation**: one canonical semantic tree shared by parsing, transformation, validation, normalization, stringification, and differencing.

The processor adopts structural specifications, not their processing stack. It uses local interfaces and its own syntax recognition. `yaml` is the only runtime dependency. No micromark, remark, unified, mdast-util, or unist-util implementation or test parser oracle is used.

## 🔄 Processing Pipeline

```mermaid
flowchart TD
  source[Original source] --> view[Source views and original coordinates]
  view --> blocks[Block and container states]
  blocks --> events[Positioned block events]
  view --> inline[Shared inline bracket and delimiter recognition]
  events --> builder[AST builder]
  inline --> builder
  builder --> resolution[Namespace resolution and source validation]
  resolution --> adapters[Registered body hooks and native validation]
  adapters --> hooks[Bottom-up onNode transformations]
  hooks --> validation[Transformed tree validation]
  validation --> ast[Canonical semantic AST]
  ast --> writer[Canonical writer]
  ast --> differ[Semantic differ]
  inline --> projection[Read-only label projection]
  projection --> writer
```

The syntax layer owns recognition and source boundaries. The semantic builder owns node construction, namespace resolution, and source assertions. Hooks cannot hide an invalid source identity or closing assertion because validation precedes transformation. The result is validated again before it is published.

Tokens, source views, bracket/delimiter records, definition indexes, traversal paths, and read-only projections are temporary implementation structures. They are not another independently editable AST.

## 📦 Module Structure

```text
src
├── lexer
│   ├── block.ts + block/       # block dispatch with leaf, MDCX, opaque, and table recognizers
│   ├── container.ts + container/ # list and quote ownership
│   ├── source.ts               # mapped source views, extents, coordinates, and shared context
│   ├── indentation.ts          # visual indentation counting and removal
│   └── mapping.ts, controls.ts, definition.ts, boundary.ts, whitespace.ts
├── syntax/inline               # brackets, runs, tokens, literals, resources, HTML, and projections
├── parser
│   ├── inline.ts + inline/     # inline AST construction and annotation ownership
│   ├── annotation.ts + annotation/ # restricted mapping composition and validation
│   ├── adapters.ts + adapters/ # body hook dispatch and fragment source mapping
│   └── build.ts, errors.ts, extents.ts, frontmatter.ts, types.ts
├── tree
│   ├── validation.ts + validation/ # shape, containment, metadata, range, record, and adapter registration checks
│   └── normalize.ts, resolution.ts, traversal.ts
├── stringifier
│   ├── block.ts + block/       # flow dispatch and literal blocks
│   ├── inline.ts + inline/     # phrasing dispatch, formatting, and references
│   └── annotation.ts, context.ts, delimiter.ts, document.ts, indentation.ts,
│       metadata.ts, resource.ts, table.ts, text.ts
├── differ                       # delta, similarity, indexing, matching, and operations
├── validator             # schema types, root narrowing, attribute and content-model checks
├── selector              # query types, attribute conditions, and heading sections
├── patcher               # edit checks, target resolution, splice planning, rendering, post-condition
├── types                 # local recursive structural interfaces
├── mdcx.ts               # immutable document object: json, get, select, stringify, diff
├── parse.ts              # document and fragment parsing entry points
├── stringify.ts          # document writer entry point
├── diff.ts               # semantic comparison entry point
├── hash.ts               # version-tagged digest of one node's canonical content
├── validate.ts           # schema validation entry point used by Mdcx.validate
├── select.ts             # node selection entry point
├── patch.ts              # source patching entry point
└── index.ts              # minimal public exports: entry points, Mdcx, errors, types
spec
├── commonmark            # pinned fixtures, faithful renderer, registry, reports
├── lexer                 # syntax state regressions
├── parser                # semantic construction and original positions
├── tree                  # external-tree and normalization contracts
├── stringifier           # representability and output regressions
├── differ                # identity, movement and delta contracts
└── roundtrip             # independent generated ASTs and fixed points
```

### Ownership boundaries

| Component                                 | Responsibility                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `lexer/source.ts`                         | Map UTF-16 boundaries, source extents, points, and shared parsing context to original input     |
| `lexer/indentation.ts`                    | Count and remove visual indentation without changing source ownership                           |
| `lexer/block.ts` and `lexer/container.ts` | Establish lists, quotes, literal fences, definitions, tables, and MDCX ownership                |
| `syntax/inline`                           | Resolve code runs, bracket roles, escapes, delimiter eligibility, resources, and labels once    |
| `parser/annotation.ts` and helpers        | Validate the restricted YAML/JSON attribute model and resource limits                           |
| `parser/frontmatter.ts`                   | Read one bounded document metadata mapping                                                      |
| `parser/extents.ts`                       | Record where each node's attribute mapping, reference and front matter are written, for `patch` |
| `parser/build.ts`                         | Build semantic nodes, apply namespace selection, validate source ownership, run transformations |
| `parser/adapters.ts`                      | Dispatch body hooks with package recursion, fallback, and envelope retention                    |
| `tree/validation.ts` and helpers          | Check complete external shapes, containment, attributes, identities, and cycles                 |
| `tree/traversal.ts`                       | Traverse `children` only and extract identity and semantic text                                 |
| `tree/normalize.ts`                       | Produce the shared semantic projection for comparison                                           |
| `stringifier/context.ts`                  | Resolve writer controls once                                                                    |
| `stringifier/metadata.ts`                 | Detect semantic metadata requiring source representation                                        |
| `stringifier/indentation.ts`              | Apply structural prefixes without discarding literal whitespace                                 |
| `stringifier/delimiter.ts`                | Select collision-safe literal delimiters                                                        |
| `stringifier/resource.ts`                 | Serialize destinations, titles, and reference associations                                      |
| `stringifier/text.ts`                     | Escape literal text for the active Markdown context                                             |
| `validator` and `validate.ts`             | Check a frozen tree against a content-model schema without changing it                          |
| `selector` and `select.ts`                | Pick nodes by node-level criteria with their paths and source ranges, without changing the tree |
| `patcher` and `patch.ts`                  | Edit source in place by node, then prove the result parses back to the requested edits          |
| `differ`                                  | Match snapshots and generate explicit source/target paths without synthesizing references       |
| `hash.ts`                                 | Digest `normalizeNode` output under a normalizer version tag, so equal meaning hashes equal     |

### State transitions

- A legal fence opener records marker character, opening run length, indentation, container context, and position. Only a matching legal closer exits opaque code; other fence-like lines remain literal. CommonMark permits EOF to end a fence.
- Block structure is recognized before inline regions are interpreted. Definitions are collected before document-level reference resolution.
- Definition recognition bounds label lookahead and scans destination/title lines without copying the remaining document for each definition. Consumed lines retain their original source coordinates.
- Inline code matches an equal backtick run. Contents are opaque; surrounding formatting cannot reinterpret them.
- Brackets retain link/image roles and nested context. Delimiter runs retain opening/closing eligibility and run lengths; recursive formatting is constructed from resolved pairs.
- Attribute scanning tracks quote/escape mode and balanced mapping/sequence collections. A brace inside a quoted string does not close the mapping.
- MDCX named bodies consume exactly two prefix spaces. Dedent/EOF finishes ownership; a local aligned closer verifies that owner. A mismatch cannot search ancestors or reparent content.
- An annotated HTML boundary is established before native opaque HTML scanning. Its aligned closer remains MDCX control even when the HTML is unclosed.
- Ordinary failed Markdown recognition falls back to text. Committed malformed MDCX syntax produces a diagnostic; recovery is explicit and never an undiagnosed success.

Each recognition loop consumes source, resolves pending work, changes state, or terminates. Shared budgets cross nested block/inline paths. Performance claims come from increasing-size measurements, not the presence of a state machine alone.

## 🧩 Canonical AST

### Native and application shapes

Ordinary Markdown keeps mdast discriminators and fields: `heading.depth`, recursive phrasing `children`, literal `value`, `link.url/title`, textual `image.alt`, standard reference associations, and `list` → `listItem`. Omitted `kind` equals `common`; native nodes have no `form`.

Application nodes have an explicit non-common namespace `kind`, construct classification `type`, and `form: 'block' | 'inline' | 'document'`. Markdown-shaped application nodes retain native fields and containment. Named constructs use category-correct `children`, even if their classification resembles Markdown. Checking `type: 'heading'` alone is insufficient to prove a required `depth` on an open application union; check that `kind` is absent or `common` before relying on native fields.

```ts
// Native Markdown heading:
{ type: 'heading', depth: 2, children: [{ type: 'text', value: 'Welcome' }] }

// Application-classified Markdown heading:
{ type: 'heading', kind: 'notion', form: 'block', depth: 2,
  children: [{ type: 'text', value: 'Welcome' }] }

// Named application construct, whose name does not imply a native heading:
{ type: 'heading', kind: 'notion', form: 'block',
  children: [{ type: 'paragraph', children: [{ type: 'text', value: 'Body' }] }] }
```

When a named and Markdown-shaped application node have exactly the same semantic shape, no origin flag distinguishes them. The writer prefers the representable native shape. Persistent fields never hide under `data` or an external table.

### Documents and namespaces

A common document is `type: 'root'`. An application document can use `type: 'page'`, `database`, or another valid classification, with `kind` and `form: 'document'`. Document forms are forbidden among descendants.

Front matter maps `kind`, `type`, and `ref` directly to root fields. Remaining keys become `attributes`. `document` options supply only missing metadata; explicit front matter wins per field and per attribute key. A common root cannot use an application classification. Document metadata never becomes content defaults.

Content namespace precedence is:

1. Explicit valid selector; bypass the resolver.
2. `resolveNodeKind` called once on deeply read-only semantic context.
3. Valid `defaultNodeKind`.
4. `common` for inferred native content, `custom` for named constructs, or `html` for raw block HTML in the MDCX profile.

The pipeline applies to ordinary blocks/structural nodes and explicit inline constructs; unannotated phrasing remains native. Invalid default or resolver results are errors; only `undefined` means no determination. There is no parent inheritance or built-in application registry.

`MdcxNode<A>` and recursive content unions preserve supplied namespace literals. `ParsedNamespace<A>` also admits checked open source namespaces through `RuntimeNamespace`; dynamic resolution is not represented as a falsely known literal.

### Containment and supported extensions

`children` is the single structural axis. Literal nodes have `value`, and images have textual `alt`; JSON attributes named `children` are never traversed as nodes.

- Root, blockquotes, list items, and custom block bodies contain permitted flow and definition nodes.
- Paragraphs and headings contain phrasing. Nested links are prohibited through formatting and custom wrappers as well as direct children.
- Lists contain only list-item shapes. GFM task state is `listItem.checked`; absent/null and unchecked `false` remain different.
- Tables contain rows; rows contain cells; cells contain permitted phrasing. The first row is the header. Alignment belongs to `table.align`.
- Application block and inline forms control placement independently of classification. Literal HTML has context-sensitive placement too.
- Application documents cannot be nested. Cycles, unknown incomplete shapes, invalid persistent fields, and duplicate namespace/ref identity are rejected.

Supported extension shapes are GFM `delete`, task lists and tables, plus the approved whole-line `$$value$$` math grammar. This is not a claim to support every GFM feature or every mdast extension. Richer tables, editable captions, layouts and columns are explicit application constructs.

### HTML annotation ownership

See [HTML blocks](SYNTAX.md#html-blocks) for executable examples. In MDCX, raw block HTML defaults to `kind: 'html'`, `type: 'html'`, `form: 'block'`, with literal `value`. Other explicit/resolved namespaces are allowed. Pure CommonMark retains native HTML.

HTML annotations are block-only. An owning annotation accepts an unindented following HTML target or an exactly two-space-prefixed body. Its aligned own-line `;;` closes the annotation before the native HTML scanner can absorb it. The HTML literal is preserved without adding a missing HTML end tag. An indented marker in an owned body is literal content. Unannotated opaque HTML still treats marker-looking text as HTML content.

With `type` included, the writer can use a qualified HTML selector and two-space body. Default `auto` omits optional HTML closers because literal HTML has no flow children; the indentation boundary remains. Explicit `all` emits a closer only when `closing` is included. Inline raw HTML remains valid Markdown phrasing but cannot carry an inline annotation.

## 🔑 Identity and semantic differences

Persistent identity is `(kind ?? 'common', ref)`. It is optional and unique within a document. Classification and application-form changes do not replace it. Parsing, stringification, normalization, and ordinary differencing never generate or rewrite refs.

The differ validates both input snapshots and uses shared structural traversal and semantic projections. Explicit identities anchor matching; anonymous content can be matched structurally/textually without persisting a synthesized identity. Attribute objects and processing data never create hidden descendants.

Operations use `sourcePath` and/or `targetPath` in their respective snapshots. Paths alternate `'children'` and child indexes. Insert/delete payloads contain the affected subtree; moves and updates identify both old and new nodes. Updates describe semantic own fields separately from descendant operations. These operations are descriptions of two snapshots, not sequential instructions against a mutating array.

## Semantic normalization

The internal `normalize()` validates first, then returns semantic JSON. It is not exported; `diff()` and `Mdcx.diff()` expose it as an empty operation list. It is also the shared comparison contract for round-trip tests and differencing:

- Exclude node `range` and processing `data`; preserve those names inside attributes.
- Equate omitted `kind` with explicit `common`; absent attributes with `{}`.
- Ignore mapping insertion order by recursively sorting keys by UTF-16 code units. Preserve array/child ordering.
- Equate null with omission for `title`, `label`, `alt`, `lang`, `meta`, `checked`, `align`, and `start`.
- Equate false/null with omission for `ordered` and `spread`; equate list `start: 1` with omission.
- Equate empty image/image-reference `alt` with omission. A reference `label` equal to the decoded identifier is its default; differing labels remain significant.
- Merge adjacent native text with only `type`/`value`; remove such empty text. Annotated/application text is not coalesced.
- Normalize numeric negative zero to JSON zero.

Classification, application namespace/form, refs, typed attributes, literal values, nondefault list/task/table fields, reference associations, titles, document metadata, and child relationships remain significant. Validation and serialization reject invalid/unrepresentable values rather than normalizing away loss.

## Schema validation

`Mdcx.validate(schema)` checks an already valid tree against an application content model. It never changes the tree. On success it returns the same `Mdcx` instance with a narrower static type; on failure it throws `ValidationError` with `code: 'MDCX_SCHEMA_VIOLATION'` and every issue in document (preorder) order. A malformed schema throws `ValidationError` with `code: 'MDCX_SCHEMA_INVALID'` and no issues before any node is checked. Standard Schema cannot reveal whether a validator is asynchronous without calling it, so an asynchronous attribute validator throws the same error when it first runs, and a rule that matches no node never runs its validators. Type narrowing uses only exact-selector rules; a wildcard selector narrows `kind` and `type` but no rule fields, because a more specific rule may apply to each matching node.

```ts
interface MdcxSchema {
  root?: NodeSelector | NodeSelector[]; // the root must match one
  nodes?: Record<NodeSelector, NodeRule>;
  unknown?: 'allow' | 'reject'; // default 'allow'
}

interface NodeRule {
  ref?: boolean | RegExp; // true: required; false: forbidden; RegExp: required and matching
  attributes?: StandardSchemaV1 | Record<string, StandardSchemaV1>;
  additionalAttributes?: boolean; // default true; per-attribute validators only
  children?: Array<
    | NodeSelector
    | { node: NodeSelector | NodeSelector[]; min?: number; max?: number }
  >;
}
```

- **Selectors.** A selector is `kind:type`, where native nodes use `common` (an omitted `kind` counts as `common`) and either side may be `*`. A node uses exactly one rule: the first of `kind:type`, `kind:*`, `*:type`, `*:*` present in `nodes`. With `unknown: 'reject'`, a node without a rule is an issue; `'common:*': {}` admits all native nodes.
- **References.** A `RegExp` is tested with `String.prototype.search`, so `lastIndex` and the global flag have no effect. Anchor the pattern to require a full match.
- **Attributes.** Validators are any [Standard Schema v1](https://standardschema.dev) implementation (Zod, Valibot, ArkType, ...); the interface is vendored, so there is no runtime dependency. A whole-object validator receives `attributes ?? {}`. A per-attribute validator receives the value or `undefined`, so optionality belongs to the validator. Validator output, including transforms and defaults, is discarded. Issue paths are prefixed with the attribute name and reported as `attribute`.
- **Children.** `children` is an ordered content model over the node's `children`; a node without `children` has none. A bare selector matches exactly one child. A step `{ node, min = 0, max = Infinity }` matches a run of consecutive children, each matching one of its selectors. The whole sequence must be consumed. Matching explores every repetition count, so the result does not depend on greedy choices. A failure reports the first position no alternative could accept. Omitting `children` allows any children.
- **Issues.** Each issue has `message`, the structural `path` (alternating `children` and indexes), the node `selector`, and `ref`, `range`, and `attribute` when known.

### Static narrowing

`validate` takes the schema as a `const` type parameter and returns `Mdcx<A, ValidatedRoot<A, R, S>>`; `json()` and `toJSON()` return that root type. Only a declared `root` narrows: root members excluded by the root selectors are dropped, the selector's `kind` and `type` become literals, and the fields declared by the rule registered under that exact selector replace their previous types. `ref: true` or a pattern makes `ref` a `string`. Attributes take each validator's input type, with optional keys for validators that accept `undefined`. `children` becomes an array of the nodes named by the content model, narrowed recursively by their own exact rules. Wildcard rules are checked at run time but do not narrow. `get()` keeps returning the general node type, because a reference does not determine a selector statically.

## Source coordinates and resource limits

`SourceView` maps every UTF-16 boundary in an embedded view to its original input boundary. Its internal `offsetAt` lookup reads a dense Float64 `DataView`, including the terminal boundary, without substituting fallback offsets. Syntax cursors supply integer boundaries; slices, joins, and removed prefixes retain the corresponding original offsets. Removing a container prefix changes the view, not the origin mapping. Positions use one-based lines/columns and end-exclusive UTF-16 offsets; non-BMP characters count as two code units. CRLF/CR/LF and tabs are recognized in their source context; decoded entity/escape lengths never reconstruct positions.

A node range covers its corresponding full syntax extent, including owning annotation/closing markers where present. Tokens may retain additional spans needed by syntax recognition. Node `range` and processing `data` are outside semantic source round-trip guarantees. The token stream is not advertised as a source-preserving concrete syntax tree.

| Resource                       | Limit                                     |
| ------------------------------ | ----------------------------------------- |
| Single-line annotation mapping | 16,384 UTF-8 bytes                        |
| Front matter payload           | 65,536 UTF-8 bytes                        |
| Mapping/sequence depth         | 16, counting the outer mapping as depth 1 |
| Shared syntax/tree nesting     | 128                                       |

The YAML 1.2 Core profile rejects duplicate/non-string keys, tags, anchors, aliases, merge keys, unsupported collection syntax, nonfinite/unsafe numeric values, and values outside JSON. Programmatic attributes reject undefined, sparse arrays, functions, symbols and cycles. Prototype-like dictionary keys remain data.

Before semantic YAML composition, `parser/annotation/nesting.ts` consumes the installed YAML parser's iterative concrete-syntax stage and walks its collection tokens with an explicit stack. It enforces depth 16 before recursive composition can exhaust the JavaScript stack, including implicit mappings in flow sequences such as `[key: value]`. Quotes, comments and block scalar bodies remain opaque. The existing byte caps bound this temporary syntax tree; it is discarded after validation and never becomes a second semantic AST. Inline mappings, block headers and front matter supply original-source coordinate mappings, so depth diagnostics identify the offending collection even inside Markdown container or after CRLF and Unicode content.

## Canonical output and representability

The writer reads resolved validated semantics and applies one shared inclusion policy. Kind/type selectors are emitted only when `type` is included; omitted classifications are recovered by native syntax or registered body recognizers where possible. Metadata-free structural nodes do not require annotation envelopes. Attribute keys prioritize `title`, then UTF-16 ordering; nested dictionaries are deterministic too.

Canonical block headers separate components, including the opening reference, with one space. Named container bodies use two-space indentation; inferred native targets can follow at the same indentation. Default `closingMarkers: 'auto'` omits single-child closers. `all` requests all optional closers and `none` omits them; optional closers require `closing` in the inclusion list.

Code spans/fences choose noncolliding delimiters. Context-aware escapes and native annotation envelopes preserve structural boundaries and syntax-looking text. With all necessary classifications and metadata included and the same adapter registry, the guarantees for representable trees are:

```text
normalize(parse(stringify(ast))) = normalize(ast)
stringify(parse(stringify(parse(source)))) = stringify(parse(source))
```

Byte-for-byte source spelling is not preserved. Delimiter spelling, whitespace, quote style, list markers and mapping order may canonicalize.

The CommonMark writer selects emphasis markers across adjacent formatting boundaries, keeps code contents opaque, and preserves list/item spread through their blank-line boundaries. Ordered markers stay within CommonMark's nine-digit limit even when the list starts at `999999999`; later marker numbers do not change the list's semantic start. Separate blockquotes use an unprefixed blank line, while multiple blocks inside one quote retain the quote prefix on separating lines.

Some structurally describable values have no approved source representation and fail explicitly: empty or CR/LF inline code; `inlineMath`; display math with unsupported metadata/newlines/NUL/colliding `$$`; invalid list spread combinations; malformed tables; inline HTML metadata; and image-label annotations whose semantic fields would be flattened into `alt`. Separately editable rich image captions require an application construct. The CommonMark writer rejects extension metadata/features or boundaries it cannot represent under that profile.

A tight list item whose paragraph is followed by another paragraph or a definition requires a blank line to preserve that boundary in CommonMark, which would change its spread. The CommonMark writer rejects this state explicitly. MDCX preserves the same tree with native annotation envelopes; it remains a valid AST.

Reference links and images require a matching definition in the document being serialized. This also applies to shortcut and collapsed references. A standalone reference without that document context fails; the writer never invents a definition or substitutes text.

An HTML literal must occupy exactly one native HTML block. For example, incomplete `<foo`, a trailing blank line after `<div>`, or prose after a closed `<style>` block cannot be emitted as one unchanged HTML node. These values fail explicitly. An unclosed `<style>` block remains representable: the MDCX annotation boundary closes its ownership without adding an HTML end tag.

## Source patching

`patch` edits source text, not the tree. `stringify` would normalize every byte it writes, so `patch` writes only the spans its edits name and copies the rest of the source unchanged.

```mermaid
flowchart LR
  source[Source] --> parse[parseWithExtents]
  parse --> plan[planPatch: check, resolve, splice]
  plan --> apply[Apply splices from the end backwards]
  apply --> reparse[parse]
  reparse --> verify[verify post-condition]
  verify --> schema[Optional schema check]
```

| Module                                                            | Responsibility                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `patcher/edits.ts`                                                | Reject malformed edits and non-JSON attribute values with `TypeError` before any planning                                                                                                                                      |
| `patcher/targets.ts`                                              | Resolve a match or query to one sibling run; refuse a match whose node or extent changed as `stale`                                                                                                                            |
| `patcher/plan.ts`                                                 | Plan every edit against the original source, group attribute changes per node, refuse overlapping splices                                                                                                                      |
| `patcher/removal.ts` and `patcher/removal/`                       | Remove nodes with the spaces or lines they own, merge removals of siblings that touch or that only spaces on one line separate (`runs.ts`), and let insertions and text edits beside a removal take its place (`placement.ts`) |
| `patcher/attributes.ts` and `patcher/mapping.ts`                  | Edit a written mapping or front matter in place through YAML source ranges, or add the narrowest annotation the node's place allows                                                                                            |
| `patcher/nodes.ts`, `patcher/layout.ts`, `patcher/indentation.ts` | Write replacements and insertions in the layout of their place: block, list item, table row or cell, or phrasing, keeping container prefixes and indentation                                                                   |
| `patcher/replacement.ts`                                          | Find a `replaceText` search in a node's content and continue each new line in the container of the block the match is in                                                                                                       |
| `patcher/lines.ts`                                                | Find line and blank-line boundaries for LF, CRLF and bare CR sources alike                                                                                                                                                     |
| `patcher/verification.ts` and `patcher/verification/expected.ts`  | Build each edited parent's expected children from the plan and match the reparsed children against them by position                                                                                                            |
| `patcher/text.ts`                                                 | Check that edited phrasing reads as its kept text with the inserted content's text in place, parsing inserted source with the document's definitions                                                                           |
| `patcher/errors.ts`                                               | `PatchError` and its codes, attributed to the failing edit; a `StringifyError` while writing content becomes `unsupported`                                                                                                     |

The metadata extents are internal. `parseWithExtents` records them in a table keyed by node type and source offsets. A public node's `range` and `NodeMatch.range` stay plain `SourceRange` values, and no extent field reaches a public node.

Every splice is computed from the original source. Splices are applied in descending offset order, so earlier offsets stay valid. Planning refuses two splices that overlap or insert at one offset, because their order would be ambiguous.

The post-condition makes a wrong edit fail instead of returning corrupted source. `verify` walks the original and reparsed trees together from the root. For each parent an edit changes at or below, `patcher/verification/expected.ts` builds the expected child list from the plan, and the reparsed children are matched against it by position, never by searching for a type:

- A kept child the batch does not touch must hash as before. A kept child edited within keeps its type, namespace and reference, takes the requested attributes, and is checked the same way one level down.
- An inserted node must hash as the content. Inserted source text must form exactly one block child, or any run of inline children. A row written from source, or holding a text edit, must keep every written cell.
- In inline content, plain text merges with its neighbours, so only children with metadata are matched by position, and the parent's text must read as its kept text with the inserted content's own text in place, so inserted markup cannot absorb a neighbour. That text is compared as the parser leaves it, with runs of whitespace as one space and the edges trimmed. A `replaceText` splice may reshape only the inline children it overlaps: they are expected as their source with the splice applied, read like inserted source, and another edit that targets one of them is refused. A code block holding a text edit must hold its original value with each requested replacement where its splice maps into the value: value lines end as their source lines do, so a search may span a container prefix or code indentation.
- A list or item edited within keeps whether it is loose, unless a structural edit changes its children or, for a list, its items' children.
- GFM pads a short row with empty cells that have no source. They are not expected children, and the patched row may end with any number of them. Every written cell, empty or not, is a real child, so a row with more cells than its table is refused.

Any mismatch throws `invalid-result`.

Node content is written by the shared stringifier with every metadata selection included. A `WriterContext.isClassified` predicate omits the `common:` selector, so inserted nodes take the plain form a person would write. Writer contexts that do not set the predicate write exactly as before.

## 🎯 Structural specification targets

These pinned revisions define shapes and distinctions; they do not supply processing dependencies.

| Specification                                                                                       | Target revision                            |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| [mdast](https://github.com/syntax-tree/mdast)                                                       | `c034ec9ddb8ca2ab16de90d668433624bdd92179` |
| [unist](https://github.com/syntax-tree/unist)                                                       | `8b10b6113c1463113b879f423d605547e04efd0d` |
| [DefinitelyTyped mdast](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/mdast) | `7b934bd28d2a52cb7594bff429916db529a43afd` |
| [GFM table](https://github.com/syntax-tree/mdast-util-gfm-table)                                    | `d0d2278cb624b8258dfc8c9dfbdfdf944df9b3cd` |
| [Math](https://github.com/syntax-tree/mdast-util-math)                                              | `23647664692ae59be25896d0099ba3f7157d6a76` |
| [Directive](https://github.com/syntax-tree/mdast-util-directive)                                    | `a683327fafc4e48f81caf8d09d15fef8dd42a627` |

MDCX application nodes are not generic `textDirective`, `leafDirective`, or `containerDirective` nodes: JSON-valued attributes, namespace/classification, explicit form, persistent identity, and MDCX boundaries have their own contract.

## 📝 Verification

The repository pins [CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/) and its 652 official examples in [spec/commonmark/spec.json](spec/commonmark/spec.json), with [provenance](spec/commonmark/provenance.json) and [license](spec/commonmark/LICENSE). Tests run offline after dependency installation. A faithful test-only AST-to-HTML adapter neither reparses source nor repairs the tree. Each official source also has separate semantic round-trip and immediate fixed-point tests for MDCX output and for output using the explicit CommonMark profile.

`pnpm test:commonmark:report` runs the full suite and reports executed official cases, source cycles, and behavior-registry evidence. It fails if a linked registry test is absent, skipped, or failing. `pnpm test:commonmark` runs the focused CommonMark suites without the complete registry gate. The [behavior registry](spec/commonmark/registry.json) maps C, R and AUD obligations to executable evidence; linked passing cases and complete obligation coverage are separate statuses. Independently generated ASTs test serialization without treating parser output as the only valid tree generator.

`pnpm test:coverage`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` are separate gates. Consumer builds and packed ESM/declaration checks validate the public package surface. Increasing-size performance cases record actual times/memory where practical; no streaming, incremental, asymptotic complexity, or percentage claim follows without evidence for that specific property.

## Custom block content adapters

The exported `Adapter<Node>` contract registers paired body parse/write hooks through the parser and writer options. Semantic type keys select explicitly typed blocks; untyped recognition follows registry order. For untyped content, a hook returning `null` advances to the next registered recognizer, then native fallback. The package applies source identity and nesting checks independently of returned content and validates the resulting native tree.

Body hooks run within the existing package pipeline. Recursive context helpers retain adapters, options, and document reference context. Unchanged lexical bodies reuse their original source view and coordinates; transformed fragments omit node ranges rather than publishing fragment-relative positions as document positions. Default helpers bypass the current hook without disabling descendant hooks. The writer adds the owning annotation envelope around a custom body and applies `includes` in the same traversal. The strict CommonMark profile remains independent of application content hooks. Neither registration nor an output option selects a separate parser, writer, or differ.
