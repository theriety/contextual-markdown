import { assertCloser } from '#lexer/controls';
import { sliceView } from '#lexer/source';
import { trimSpace } from '#lexer/whitespace';

import type { BlockHeader } from '#lexer/controls';
import type { BlockSource, SourceLine } from '#lexer/types';

/** complete lexical opening before body ownership */
export interface BlockInput extends BlockSource {
  header: BlockHeader;
}

/** indentation-owned body lines and their exclusive source boundary */
export interface OwnedBody {
  /** mapped body lines with the owner's indentation removed */
  body: SourceLine[];
  /** first line outside the owned body */
  end: number;
}

/**
 * consumes exactly the MDCX body prefix before Markdown recognizes opaque regions
 * @param input complete opening context
 * @param shouldTrimTrailing whether named-container separator lines are discarded
 * @returns the mapped body and its original exclusive line boundary
 */
export function readOwnedBody(
  input: BlockInput,
  shouldTrimTrailing = true,
): OwnedBody {
  const { lines, index, header } = input;
  const body: SourceLine[] = [];
  const prefix = ' '.repeat(header.indent + 2);
  let end = index + 1;

  for (let current = lines[end]; current; current = lines[end]) {
    if (!trimSpace(current.view.text)) {
      body.push({
        ...current,
        view: sliceView(
          current.view,
          current.view.text.startsWith(prefix) ? prefix.length : 0,
        ),
      });
      end++;
      continue;
    }

    // a closer at the header's indent, or any shallower line, ends the body
    if (!current.view.text.startsWith(prefix)) {
      break;
    }

    body.push({
      ...current,
      view: sliceView(current.view, header.indent + 2),
    });
    end++;
  }

  while (
    shouldTrimTrailing &&
    body.length > 0 &&
    !trimSpace(body.at(-1)?.view.text)
  ) {
    body.pop();
  }

  return { body, end };
}

/**
 * validates an aligned local closer after target ownership is established
 * @param input opening context
 * @param end first line outside the owned body
 * @returns first line after a consumed closer, otherwise the body boundary
 */
export function consumeCloser(input: BlockInput, end: number): number {
  const { lines, header, context } = input;
  let closingLine = end;

  while (
    closingLine < lines.length &&
    !trimSpace(lines[closingLine]?.view.text)
  ) {
    closingLine++;
  }

  const closing = lines[closingLine];

  if (closing?.view.text.startsWith(' '.repeat(header.indent) + ';;')) {
    assertCloser(closing.view.text.slice(header.indent), header, {
      context,
      view: closing.view,
    });

    return closingLine + 1;
  }

  return end;
}
