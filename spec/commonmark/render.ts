interface RenderContext {
  definitions: ReadonlyMap<string, HtmlNode>;
  isFlow: boolean;
  isTight: boolean;
}

/** native-only HTML adapter for the offline CommonMark fixture harness */
type HtmlNode = Record<string, unknown>;

/**
 * renders the supplied semantic tree without parsing or repairing it
 * @param tree production parser result or independent native fixture
 * @returns CommonMark HTML, including its block newlines
 */
export function renderHtml(tree: unknown): string {
  const root = getNodeRecord(tree);

  if (root.type !== 'root') {
    throw new TypeError('HTML fixture adapter requires a native root');
  }

  const definitions = new Map<string, HtmlNode>();
  collectDefinitions(root, definitions);

  return renderNode(root, { definitions, isFlow: true, isTight: false });
}

function renderNode(node: HtmlNode, context: RenderContext): string {
  if (node.kind !== undefined && node.kind !== 'common') {
    throw new TypeError('HTML fixture adapter rejects application namespaces');
  }

  const renderInline = (): string =>
    getChildren(node)
      .map((child) =>
        renderNode(child, { ...context, isFlow: false, isTight: false }),
      )
      .join('');
  const renderFlow = (): string =>
    getChildren(node)
      .map((child) =>
        renderNode(child, { ...context, isFlow: true, isTight: false }),
      )
      .join('');

  switch (node.type) {
    case 'root':
      return renderFlow();
    case 'text':
      return escapeHtml(getStringField(node, 'value'));
    case 'paragraph':
      return context.isTight ? renderInline() : `<p>${renderInline()}</p>\n`;
    case 'heading':
      return renderHeading(node, renderInline());
    case 'blockquote':
      return `<blockquote>\n${renderFlow()}</blockquote>\n`;
    case 'thematicBreak':
      return '<hr />\n';
    case 'break':
      return '<br />\n';
    case 'emphasis':
      return `<em>${renderInline()}</em>`;
    case 'strong':
      return `<strong>${renderInline()}</strong>`;
    case 'inlineCode':
      return `<code>${escapeHtml(getStringField(node, 'value'))}</code>`;
    case 'code':
      return renderCode(node);
    case 'html': {
      const value = getStringField(node, 'value');

      return context.isFlow && !value.endsWith('\n') ? `${value}\n` : value;
    }
    case 'definition':
      return '';
    case 'link':
      return `<a href="${escapeHtml(encodeDestination(getStringField(node, 'url')))}"${formatTitleAttribute(node)}>${renderInline()}</a>`;
    case 'image':
      return `<img src="${escapeHtml(encodeDestination(getStringField(node, 'url')))}" alt="${escapeHtml(getNullableString(node, 'alt') ?? '')}"${formatTitleAttribute(node)} />`;
    case 'linkReference':
    case 'imageReference': {
      const definition = context.definitions.get(
        getStringField(node, 'identifier'),
      );

      if (!definition) {
        throw new TypeError('Unresolved semantic reference');
      }

      const url = escapeHtml(
        encodeDestination(getStringField(definition, 'url')),
      );

      return node.type === 'linkReference'
        ? `<a href="${url}"${formatTitleAttribute(definition)}>${renderInline()}</a>`
        : `<img src="${url}" alt="${escapeHtml(getNullableString(node, 'alt') ?? '')}"${formatTitleAttribute(definition)} />`;
    }
    case 'list':
      return renderList(node, context);
    case 'listItem':
      return renderListItem(node, context);
    default:
      throw new TypeError(`Unsupported CommonMark node: ${String(node.type)}`);
  }
}

function renderList(node: HtmlNode, context: RenderContext): string {
  if (typeof node.ordered !== 'boolean') {
    throw new TypeError('Missing list ordered flag');
  }

  const tag = node.ordered ? 'ol' : 'ul';
  const start = node.start;

  if (start !== undefined && start !== null && typeof start !== 'number') {
    throw new TypeError('Invalid list start');
  }

  const attribute =
    node.ordered && start !== undefined && start !== null && start !== 1
      ? ` start="${start}"`
      : '';
  const body = getChildren(node)
    .map((child) => {
      if (child.type !== 'listItem') {
        throw new TypeError('Invalid list child');
      }

      return renderNode(child, {
        ...context,
        isFlow: true,
        isTight: node.spread !== true,
      });
    })
    .join('');

  return `<${tag}${attribute}>\n${body}</${tag}>\n`;
}

function renderListItem(node: HtmlNode, context: RenderContext): string {
  const items = getChildren(node).filter(
    (child) => child.type !== 'definition',
  );
  const body = items
    .map((child, index) => {
      const rendered = renderNode(child, { ...context, isFlow: true });
      const separator =
        context.isTight &&
        child.type === 'paragraph' &&
        index < items.length - 1
          ? '\n'
          : '';

      return `${rendered}${separator}`;
    })
    .join('');
  const prefix =
    items.length > 0 && !(context.isTight && items[0]?.type === 'paragraph')
      ? '\n'
      : '';

  return `<li>${prefix}${body}</li>\n`;
}

function renderHeading(node: HtmlNode, content: string): string {
  const depth = node.depth;

  if (
    typeof depth !== 'number' ||
    !Number.isInteger(depth) ||
    depth < 1 ||
    depth > 6
  ) {
    throw new TypeError('Invalid heading depth');
  }

  return `<h${depth}>${content}</h${depth}>\n`;
}

function renderCode(node: HtmlNode): string {
  const language = getNullableString(node, 'lang');
  const attribute = language ? ` class="language-${escapeHtml(language)}"` : '';
  const value = getStringField(node, 'value');

  return `<pre><code${attribute}>${escapeHtml(value)}${value ? '\n' : ''}</code></pre>\n`;
}

function collectDefinitions(
  node: HtmlNode,
  definitions: Map<string, HtmlNode>,
): void {
  if (node.type === 'definition') {
    const identifier = getStringField(node, 'identifier');

    if (!definitions.has(identifier)) {
      definitions.set(identifier, node);
    }
  }

  if ('children' in node) {
    for (const child of getChildren(node)) {
      collectDefinitions(child, definitions);
    }
  }
}

function getChildren(node: HtmlNode): HtmlNode[] {
  if (!Array.isArray(node.children)) {
    throw new TypeError(`Missing children on ${String(node.type)}`);
  }

  return node.children.map(getNodeRecord);
}

function getNodeRecord(value: unknown): HtmlNode {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Expected AST node object');
  }

  return value as HtmlNode;
}

function getStringField(node: HtmlNode, key: string): string {
  const value = node[key];

  if (typeof value !== 'string') {
    throw new TypeError(`Missing string ${key} on ${String(node.type)}`);
  }

  return value;
}

function formatTitleAttribute(node: HtmlNode): string {
  const title = getNullableString(node, 'title');

  return title === undefined ? '' : ` title="${escapeHtml(title)}"`;
}

function getNullableString(node: HtmlNode, key: string): string | undefined {
  const value = node[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new TypeError(`Invalid string ${key}`);
  }

  return value;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function encodeDestination(value: string): string {
  return encodeURI(value)
    .replace(/%25([0-9a-f]{2})/gi, '%$1')
    .replaceAll('[', '%5B')
    .replaceAll(']', '%5D');
}
