/**
 * prefixes every physical line without discarding literal indentation
 * @param source emitted content
 * @param prefix structural source prefix
 * @returns prefixed source
 */
export function indent(source: string, prefix = '  '): string {
  return source
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');
}
