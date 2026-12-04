import { getTextContent } from '#tree';

import { ParseError } from '../errors';

import type { LinkMatch } from '#syntax/inline/types';

import type { MdcxPhrasingContent } from '#types';

/**
 * constructs a resolved link or image
 * @param match resolved resource or association
 * @param isImage whether the bracket introduces an image
 * @param children resolved phrasing descendants
 * @returns link or image node with a destination or reference association
 */
export function linkNode(
  match: LinkMatch,
  isImage: boolean,
  children: Array<MdcxPhrasingContent<string>>,
): MdcxPhrasingContent<string> {
  if ('identifier' in match) {
    const association = {
      identifier: match.identifier,
      label: match.label,
      referenceType: match.referenceType,
    };

    return isImage
      ? {
          type: 'imageReference',
          ...association,
          alt: getAlternativeText(children),
        }
      : { type: 'linkReference', ...association, children };
  }

  return isImage
    ? {
        type: 'image',
        url: match.url,
        title: match.title,
        alt: getAlternativeText(children),
      }
    : { type: 'link', url: match.url, title: match.title, children };
}

/**
 * extracts ordinary Markdown alternatives without erasing MDCX semantics
 * @param children resolved phrasing descendants
 * @returns concatenated descendant text with line breaks preserved
 * @throws {ParseError} when an annotation cannot fit textual alternative content
 */
function getAlternativeText(
  children: Array<MdcxPhrasingContent<string>>,
): string {
  const values: string[] = [];
  const stack = [...children].reverse();

  for (let node = stack.pop(); node; node = stack.pop()) {
    // every committed annotation has a resolved kind, including common;
    // checking each descendant prevents formatting from hiding its envelope
    if (node.kind !== undefined) {
      throw new ParseError(
        'MDCX_SYNTAX_INVALID',
        'MDCX annotations cannot be represented in textual image alternatives; annotate the image itself instead.',
        node.range?.start,
      );
    }

    if ('children' in node) {
      for (const child of node.children.toReversed()) {
        stack.push(child);
      }
    } else if (node.type === 'break') {
      values.push('\n');
    } else {
      values.push(getTextContent(node));
    }
  }

  return values.join('');
}
