## ✍️ Syntax Reference

[← README](README.md) · [Architecture](ARCHITECTURE.md) · [Examples](EXAMPLE.md)

### Profiles

`parse` defaults to `profile: 'mdcx'`. Ordinary Markdown follows the native CommonMark foundation; MDCX adds semantic annotations, document metadata, GFM-shaped deletion/tasks/tables, and the approved display-math grammar. `profile: 'commonmark'` disables extensions. Source spelling may canonicalize; semantic preservation is the contract.

### Field model

| Field           | Meaning                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------ |
| `type`          | Construct/document classification: `heading`, `callout`, `page`                            |
| `kind`          | Namespace: omitted/`common`, `custom`, or an application identifier                        |
| `form`          | Required application category: `document`, `block`, or `inline`; absent on native Markdown |
| `ref`           | Optional persistent occurrence identity within its namespace                               |
| `attributes`    | JSON-compatible semantic mapping                                                           |
| `children`      | The only structural descendant axis                                                        |
| `value`         | Literal content on text/code/math/HTML nodes                                               |
| `range`, `data` | Source extent and processing metadata                                                      |

A heading's `children` are phrasing; a block container's `children` are flow nodes such as paragraphs. Literals have `value`, not a parallel text subtree. Images have textual `alt`; editable captions require an application construct.

### Document structure and front matter

```mdcx
---
kind: notion
type: page
ref: document-1
author: Alvis
---

# Introduction
```

This produces an application document with `type: 'page'`, `kind: 'notion'`, `form: 'document'`, `ref: 'document-1'`, and `attributes: { author: 'Alvis' }`. Its heading remains native unless independently classified. `database` and other valid document classifications work the same way. A common document uses `type: 'root'`.

The `document` parse option supplies missing metadata; explicit front matter wins for each field and attribute key. Document namespace does not supply child defaults. There is no second mutable raw-YAML node.

Front matter is a bounded YAML 1.2 Core mapping: block mappings/sequences, comments, and multiline scalars are supported. Tags, aliases, anchors, merge keys, duplicate/non-string keys, and unsupported values are rejected. Payload limit: 65,536 UTF-8 bytes; collection depth: 16.

### Inline annotations

Written selectors are namespace-first:

```text
:kind:type[phrasing]{attributes}#ref
```

Classification and content are required for named constructs; attributes and ref are independently optional. An unqualified name resolves through parser configuration, with `custom` as the final named fallback.

```mdcx
:person[Alice]
:person[Alice]{role: engineer}
:person[Alice]#mention-1
:notion:person[Alice]{role: engineer}#mention-1
:marker[]{checkpoint: true}#checkpoint-1
```

Namespace/classification identifiers follow `[A-Za-z][A-Za-z0-9_-]*`. References follow `[A-Za-z0-9_][A-Za-z0-9_-]*`; they are opaque and case-sensitive. In `:person[Alice]#alice.`, the period remains prose. In `:person[Alice] #alice`, the separated text is not a reference suffix.

Inline components must be adjacent and ordered selector → content → attributes → ref. Empty brackets are valid. Balanced bracket recognition respects escapes, code spans, and nested Markdown:

```mdcx
:claim[Read the **important** [explanation](https://spec.commonmark.org/)]#claim-1
```

Namespace-only/anonymous inline annotations infer one complete native target:

```mdcx
:common:[**important**]{reviewed: true}#importance
:[word]{reviewed: true}
```

Formatting and inline application constructs remain recursive. A linked image remains an image inside a link. Nested links are invalid even through wrappers. Image labels reduce to textual alt; committed MDCX metadata inside them is rejected instead of being silently flattened.

**HTML annotations are block-only.** `:html[<style>]`, `:notion:html[...]`, and an inferred inline annotation targeting HTML are invalid. Ordinary raw inline HTML remains supported Markdown content.

### Block annotations

```mdcx
:: notion:callout {tone: info} #intro
  Remember this.
;; #intro
```

Horizontal ASCII spaces/tabs may separate complete block-header components, including zero spacing after `::` and trailing horizontal whitespace. They do not split identifiers or other components. These headers are equivalent:

```mdcx
::notion:callout{tone: info}#intro
:: notion:callout {tone: info} #intro
:: notion:callout  {tone: info}  #intro
```

Canonical output separates block header components, including the opening reference, with one space. Inline reference suffixes remain adjacent. Kind/type selectors appear only when `includes` contains `type`.

Named blocks consume exactly two ASCII spaces from each body line relative to their containing context. Remaining indentation retains Markdown meaning. Dedent or EOF closes owned content; no whole-source trimming or arbitrary dedenting occurs.

```mdcx
:: notion:layout #dashboard
  :: notion:column {ratio: 2} #main
    Main content.
  ;; #main

  :: notion:column {ratio: 1} #aside
    Additional content.
  ;; #aside
;; #dashboard
```

Empty blocks are valid. Optional closers have no semantic AST node or persistent spelling field.

### Native targets and structural annotations

Namespace-only block annotations infer and modify complete Markdown shapes directly:

```mdcx
:: notion: {reviewed: true} #heading
  ## Introduction
;; #heading
```

The node is a Markdown-shaped application heading with `depth: 2`, phrasing children, `kind: 'notion'`, `form: 'block'`, attributes and ref. There is no invented wrapper.

An anonymous or namespace-only annotation needs an immediate native target. A blank line before that target is a missing-target error. Named constructs can have empty bodies; blank lines inside their owned body remain valid. The qualified HTML form below also accepts a blank separator before its literal target.

Stacked native annotations cannot overwrite metadata. An outer annotation preserves fields it does not supply. Two reference declarations, even equal ones, two nonempty attribute mappings, or conflicting explicit namespaces are errors. Equal explicit namespaces and empty mappings may compose. Each source closing assertion is checked before any `onNode` transformation can remove or replace its owner.

General one-line block annotations cover a complete target and require their terminating `;;`. Table rows and cells have intrinsic boundaries and can omit their optional terminators:

```mdcx
:: notion: {reviewed: true} #heading ## Introduction ;;
```

They cannot start inside running prose. Item annotation preserves list grouping:

```mdcx
:: {reviewed: true} #first - First ;;
- Second
```

Reference-only annotations immediately before unindented items identify those items. Structural list and paragraph nodes do not need empty annotation envelopes:

```mdcx
:: #first
- First
:: #second
- Second
```

The marker determines ordered state; task markers determine checked state. An unindented list target attaches the annotation to its first item. An indented list body instead attaches it to the list container, independently of type inclusion:

```mdcx
:: { color: red } #list
  :: #item
  - Item
```

Here `#list` and `color` belong to the container, while `#item` belongs to its item. The single-child container needs no closing marker by default.

Rows and cells remain restricted native structures:

```mdcx
| Name | State |
| --- | --- |
:: common: {reviewed: true} #row | :: common: #cell Alice ;; | Ready | ;;
```

Each closing assertion belongs to the locally annotated target. Structural annotations do not create arbitrary child types inside `list`, `table`, or `tableRow`.

The type selectors `item`, `row`, and `cell` name a native list item, table row, and table cell. Over a list or table target they annotate its first item or row, and inside a table cell they annotate that cell; an unqualified selector resolves its namespace through configuration, while a written namespace is kept. A native node of another type, such as `:: row #x - A ;;`, is a parse error under any namespace. Over any other target, such as a heading, paragraph, thematic break, or several blocks, `common:` is likewise an error, while any other or absent namespace names an application construct.

A type selector over an indented list therefore annotates its first item, whereas a namespace-only or anonymous header over the same body annotates the list container. A namespace-only one-line annotation targets its whole one-item list, so this source holds three lists:

```mdcx
- A
:: notion: #b - B ;;
- C
```

### Closing markers

A closer is an aligned own-line `;;` with an optional `#ref`. It verifies the innermost owning MDCX annotation, never searches ancestors, never declares identity, and never reparents children.

| Opening / closing                    | Result                                           |
| ------------------------------------ | ------------------------------------------------ |
| `#x` / `;; #x`                       | Valid assertion                                  |
| `#x` / `;;`                          | Valid without assertion                          |
| No ref / `;;`                        | Valid                                            |
| `#x` / `;; #y`                       | Mismatch error                                   |
| No ref / `;; #x`                     | Error; cannot assign a reference retrospectively |
| No open annotation / `;;`            | Orphan control error                             |
| Named multiline body at dedent/EOF   | Valid implicit boundary                          |
| One-line annotation without its `;;` | Error                                            |

Marker-looking text inside opaque code is literal. HTML has the explicit owning-boundary rule below.

### HTML blocks

Raw HTML keeps mdast classification `type: 'html'` and literal `value`. Under MDCX its contextual namespace fallback is `kind: 'html'`, with `form: 'block'`. Explicit namespace selectors, resolver results, and configured defaults retain their usual precedence. The CommonMark profile retains native HTML.

Without an MDCX annotation, CommonMark treats the following marker as part of the unclosed HTML block:

```markdown
<style>
;; #literal
```

Its HTML `value` is `'<style>\n;; #literal'`. The marker has no control meaning inside that opaque region. An MDCX block annotation establishes a separate ownership boundary:

```mdcx
:: html:html #styles
<style>
body { color: red }
;; #styles
```

CommonMark normally consumes subsequent lines of an unclosed `<style>` block as HTML. Here, the owning block annotation recognizes the aligned marker first. The semantic node contains:

```ts
{
  type: 'html',
  kind: 'html',
  form: 'block',
  ref: 'styles',
  value: '<style>\nbody { color: red }',
}
```

The closer is not part of `value`; no `</style>` is invented. An unindented following HTML target is accepted, including after a blank separator. With type inclusion and all closers explicitly selected, output has a two-space body boundary:

```mdcx
:: html:html #styles
  <style>
  body { color: red }
;; #styles
```

That boundary distinguishes literal marker text from annotation control:

```mdcx
:: html:html #styles
  <style>
  ;; #literal-html
;; #styles
```

Only the aligned final marker closes the annotation; `;; #literal-html` remains in the literal HTML. The rule applies in surrounding Markdown/MDCX container using their local coordinates. Closing reference mismatches still fail locally.

Explicit `closingMarkers: 'all'` emits the closer when `closing` is included. Default `auto` and `none` omit optional closers for literal HTML because it has no flow children; its body indentation/EOF still bounds it. Ordinary unannotated opaque HTML preserves marker-looking lines as content. The pure CommonMark profile never recognizes MDCX controls.

### MDCX annotation profile

Attributes are single-line YAML 1.2 Core flow mappings containing JSON-compatible values:

```mdcx
:metric[12%]{title: Growth, value: 0.12, verified: true, unit: null, tags: [finance, quarterly]}#growth
:note[Example]{text: "A closing brace: }", data: {count: 2}}#example
```

Strings, finite safe numbers, booleans, explicit null, arrays, and nested mappings retain their types. `false`, `'false'`, `null`, and absence are distinct. Quote numeric-looking identifiers such as `'0012'` and large integer IDs.

Top-level `kind`, `type`, `form`, and `ref` are reserved structural selectors and are forbidden in attributes. The same keys inside nested application data remain ordinary data. `name` is an ordinary attribute, never a structural alias.

The profile rejects duplicate/non-string keys, tags, anchors, aliases, merge keys, inline comments, multiline header syntax, unsafe integers, nonfinite values, cycles, sparse arrays, undefined, functions, and symbols. Prototype-like keys are handled as dictionary data. The full mapping limit is 16,384 UTF-8 bytes; the root collection is depth 1 and maximum depth is 16.

Canonical mappings put `title` first, then sort remaining keys by UTF-16 code units. Nested mappings use deterministic ordering. Array order is preserved. Scalar quoting protects types and delimiters.

### Namespace resolution

The public options are `defaultNodeKind` and `resolveNodeKind`:

```ts
parse(source, {
  defaultNodeKind: 'notion',
  resolveNodeKind: ({ type, attributes }) =>
    type === 'issue' && attributes.provider === 'github' ? 'github' : undefined,
});
```

Explicit selector → resolver → default → contextual fallback. Explicit `common` or `custom` is an override. Defaults are validated before parsing; only a resolver result of `undefined` falls through. Invalid results or exceptions produce diagnostics. Context contains recognized `type`, `form`, ref, deeply read-only semantic attributes, and configured default; spelling-only whitespace is excluded.

Apply independently to ordinary block/structural nodes and explicitly annotated/custom inline nodes. Unannotated phrasing remains native. There is no parent/front-matter inheritance, runtime registry, network resolution, or implicit application-specific kind mapping.

### Markdown and established extension structures

- Headings use depths 1–6 and phrasing children. `__text__` is strong emphasis.
- Links accept recursive phrasing, including images; images have textual alt.
- Lists contain list items; an unchecked task has `checked: false`, distinct from no task state.
- Tables contain rows and cells through `children`, with the first row as header and alignment on the table.
- Code and HTML are opaque literal values; code fences record marker/run and preserve language/info fields.
- Display math retains the approved whole-line `$$value$$` grammar. `inlineMath` has no approved source syntax and cannot be serialized.
- Nonstandard tables, layouts, columns and rich captions are explicit named application constructs.

### Canonical stringification

The shared recursive writer applies `includes` without mutating the input AST. Its default is `['meta', 'reference', 'attributes', 'closing']`. `meta` selects the whole front matter, independently of the node-annotation category selections. It omits kind/type selectors unless `type` is included, and omits attributes that body recognition reconstructs identically. Empty structural envelopes are omitted. Custom body inference uses the registered `custom.parse`/`custom.stringify` pair; the package retains annotation ownership.

`includes: []` emits Markdown without annotations or front matter. Excluded types and metadata may be unrecoverable; callers needing those semantics must include them explicitly. The former `omitAnnotations` option is replaced by this inclusion list.

With `defaultNodeKind`, `type` leaves out the kind a reader parsing with the same `defaultNodeKind` assigns back: that kind for a block, and for phrasing only when an annotation or its named form marks it, as unannotated phrasing stays `common`. A node written in its named form keeps its type alone, as `::note`, `:tag[...]`, or `:: list` for an application list. A shortcut reference that opens a paragraph is written in collapsed form, `[x][]`, before a node written from `:`, as `[x]:` would start a definition; it reads back as a collapsed reference. Text escapes only punctuation that would open syntax where it stands: a period after a leading number, a line-start `#`, `>`, `+`, `-`, `=` or `$`, and always `\`, `` ` ``, `*`, `_`, `[`, `]`, `<`, `|` and `~`. A paragraph's soft line breaks are written literally, except at its edges and beside a hard break, inline HTML, or a code span fenced by a backtick run, where a line start would change what they mean; a heading, table cell or annotation label encodes them as `&#10;`.

`omit` takes `select` queries, optionally naming attributes or `unwrap`, and predicates over each node and each attribute `includes` would write; it leaves the matches out of the written text without changing the tree. An unwrapped Markdown node loses its reference and attributes and takes the kind a reader assigns it unannotated, so no selector is written for it; an unwrapped application node gives way to its content. An omitted table cell or header row is written empty, any other node left without content is not written, and a reference whose definition is omitted is written as its content. What `omit` leaves out does not round-trip.

The default closing policy is `auto`. Optional closers require `closing` in the inclusion list:

| Policy | Optional multiline closers                                                   |
| ------ | ---------------------------------------------------------------------------- |
| `all`  | Emit for annotated blocks                                                    |
| `auto` | Omit for single-child blocks; emit where multi-child ownership requires them |
| `none` | Omit                                                                         |

Code fences/spans retain collision-safe delimiters. Resource destinations use ordinary Markdown parentheses when safe and escaping or angle delimiters where needed. Parsing recovers the original destination value.

### Round-trip contracts

```text
normalize(parse(stringify(ast))) = normalize(ast)
stringify(parse(stringify(parse(source)))) = stringify(parse(source))
```

These apply to representable valid semantics when all necessary classifications and metadata are included, with the same adapter registry on both sides. Selective omission intentionally weakens semantic round-trip guarantees. See [semantic normalization](ARCHITECTURE.md#semantic-normalization) for the exact field-specific defaults. Unsupported states fail explicitly; normalization cannot hide missing identities, attributes, literal content, children, or associations.

### Error behavior and positions

Strict parsing rejects malformed committed MDCX syntax and invalid AST states. `mode: 'recover'` requires `onDiagnostic`; authorized repairs are reported before a recovered result is returned. Source assertions are validated before `onNode` can remove their owners, and transformed trees are validated afterward.

Diagnostics identify syntax, namespace, attribute, identity, containment, resource, or closing-marker failures. Positions refer to original UTF-16 coordinates with end-exclusive offsets, including through container-prefix removal. Byte limits use UTF-8. Shared parsing/tree nesting ceiling is 128.

Legacy-looking strings such as `[text]{{ key: value }}` have no MDCX semantics. Ordinary Markdown handles them as text where valid; no legacy parser, mode, adapter, or global blacklist is retained.

### Grammar summary

```ebnf
identifier      = ASCII_LETTER, { ASCII_LETTER | DIGIT | "_" | "-" } ;
reference       = (ASCII_LETTER | DIGIT | "_"), { ASCII_LETTER | DIGIT | "_" | "-" } ;
selector        = identifier, [ ":", [ identifier ] ] ;
inline-named    = ":", selector, "[", phrasing, "]", [ mapping ], [ "#", reference ] ;
block-header    = "::", HSPACE*, [ selector ], HSPACE*, [ mapping ], HSPACE*, [ "#", reference ], HSPACE* ;
block-closer    = ";;", HSPACE*, [ "#", reference ], HSPACE* ;
body-prefix     = "  " ;
HSPACE          = " " | TAB ;
```

This summary omits context-sensitive native-target, inline-anonymous, one-line structural, Markdown-container, and opaque-region rules described above. It is not a standalone parser specification.

### Application body hooks

Registered `Adapter<Node>` hooks may recognize and serialize the body of a block using existing MDCX delimiters. Registration does not add syntax or change annotation ownership. The package controls envelopes, nesting, references, and omission. Pass the same registry to parsing and serialization to retain an application’s custom representations; see the [adapter API](README.md#custom-block-adapters).
