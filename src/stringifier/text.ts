import { StringifyError } from './errors';

/**
 * encodes literal text without activating Markdown or MDCX punctuation
 * @param value decoded semantic text
 * @param preserveSpaces whether leading and trailing spaces stay literal instead of encoding as `&#32;`
 * @returns safe inline source
 */
export function escapeText(value: string, preserveSpaces = false): string {
  if (value.includes('\0')) {
    throw new StringifyError(
      'Literal NUL is not representable in Markdown text.',
    );
  }

  let firstContent = 0;
  let lastContent = value.length;

  while (value[firstContent] === ' ') {
    firstContent++;
  }

  while (lastContent > firstContent && value[lastContent - 1] === ' ') {
    lastContent--;
  }

  return value.replace(
    /[\\!"#$%&'()*+,./:;<=>?@[\]^_`{|}~ \r\n\t]/g,
    (character, offset: number) => {
      if (character === ' ') {
        return preserveSpaces ||
          (offset >= firstContent && offset < lastContent)
          ? ' '
          : '&#32;';
      }

      return /[\r\n\t]/.test(character)
        ? `&#${character.codePointAt(0)!};`
        : `\\${character}`;
    },
  );
}
