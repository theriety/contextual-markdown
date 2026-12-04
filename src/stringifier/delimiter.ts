/**
 * finds a delimiter run longer than any collision in the literal
 * @param value opaque semantic content
 * @param marker delimiter character
 * @param minimum shortest supported fence
 * @returns collision-safe delimiter
 */
export function findDelimiter(
  value: string,
  marker: '`' | '~' | '$',
  minimum: number,
): string {
  let maximum = minimum - 1;
  let run = 0;

  for (const character of value) {
    run = character === marker ? run + 1 : 0;
    maximum = Math.max(maximum, run);
  }

  return marker.repeat(maximum + 1);
}
