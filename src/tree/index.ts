export {
  getChildren,
  walk,
  getIdentity,
  getTextContent,
  isNativeNode,
} from './traversal';

export {
  validateTree,
  isMarkdownShape,
  isNode,
  isRoot,
  isPhrasing,
  isFlow,
} from './validation';

export { validateAdapters } from './validation/adapters';

export { normalize, normalizeNode, CANONICAL_VERSION } from './normalize';

export {
  isNodeKind,
  resolveNodeKind,
  validateNodeKind,
  validateParseOptions,
} from './resolution';

export {
  isMarkdownFlowShape,
  isMarkdownPhrasingShape,
} from './validation/content';

export type { NodePath, VisitContext, NodeVisitor } from './traversal';

export type { NodeKindSelection } from './resolution';
