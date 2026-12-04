/**
 * text similarity metrics for block matching
 *
 * provides multiple algorithms for computing similarity between text content:
 * - jaccard: token-based set overlap
 * - levenshtein: edit distance normalized
 * - ngram: character trigram overlap
 * - combined: weighted combination of all three metrics
 */

/** parameters for computing character n-gram similarity */
export interface ComputeNgramSimilarityParams {
  textA: string;
  textB: string;
  n?: number;
}

/** mutable cap shared by one tree-matching run */
export interface SimilarityBudget {
  remainingComparisons: number;
}

/** weight for jaccard similarity in combined score */
const JACCARD_WEIGHT = 0.3;

/** weight for levenshtein similarity in combined score */
const LEVENSHTEIN_WEIGHT = 0.4;

/** weight for ngram similarity in combined score */
const NGRAM_WEIGHT = 0.3;

/** default n-gram size for character-based similarity */
const DEFAULT_NGRAM_SIZE = 3;

/** maximum exact Levenshtein work for one pair of strings */
const MAX_LEVENSHTEIN_CELLS = 1_000_000;

/** maximum text comparisons for one complete tree-matching run */
const MAX_SIMILARITY_COMPARISONS = 10_000;

/**
 * computes combined similarity using weighted metrics
 *
 * formula: 0.3 * jaccard + 0.4 * levenshtein + 0.3 * ngram
 * @param textA first text to compare
 * @param textB second text to compare
 * @returns similarity score from 0 to 1
 */
export function computeCombinedSimilarity(
  textA: string,
  textB: string,
): number {
  if (textA === textB) {
    return 1;
  }

  if (textA.length === 0 || textB.length === 0) {
    return 0;
  }

  const jaccard = computeJaccardSimilarity(textA, textB);
  const levenshtein = computeLevenshteinSimilarity(textA, textB);
  const ngram = computeNgramSimilarity({ textA, textB });

  return (
    jaccard * JACCARD_WEIGHT +
    levenshtein * LEVENSHTEIN_WEIGHT +
    ngram * NGRAM_WEIGHT
  );
}

/**
 * computes jaccard similarity based on token set overlap
 *
 * jaccard index = |A ∩ B| / |A ∪ B|
 * @param textA first text to compare
 * @param textB second text to compare
 * @returns similarity score from 0 to 1
 */
export function computeJaccardSimilarity(textA: string, textB: string): number {
  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);

  // handle empty token sets
  if (tokensA.size === 0 && tokensB.size === 0) {
    return 1;
  }

  if (tokensA.size === 0 || tokensB.size === 0) {
    return 0;
  }

  const intersection = computeSetIntersectionSize(tokensA, tokensB);
  const union = tokensA.size + tokensB.size - intersection;

  return intersection / union;
}

/**
 * computes levenshtein similarity based on edit distance
 *
 * similarity = 1 - (editDistance / maxLength) within the exact-work bound
 * returns zero when the UTF-16 length product exceeds 1,000,000 cells
 * @param textA first text to compare
 * @param textB second text to compare
 * @returns similarity score from 0 to 1
 */
export function computeLevenshteinSimilarity(
  textA: string,
  textB: string,
): number {
  const maxLength = Math.max(textA.length, textB.length);

  // handle empty strings
  if (maxLength === 0) {
    return 1;
  }

  if (textA.length * textB.length > MAX_LEVENSHTEIN_CELLS) {
    return 0;
  }

  const distance = computeLevenshteinDistance(textA, textB);

  return 1 - distance / maxLength;
}

/**
 * creates a deterministic work budget for one tree-matching run
 * @param limit optional comparison limit used by focused callers and tests
 * @returns mutable remaining-work counter
 */
export function createSimilarityBudget(
  limit = MAX_SIMILARITY_COMPARISONS,
): SimilarityBudget {
  return { remainingComparisons: Math.max(0, limit) };
}

/**
 * reserves one similarity comparison when budget remains
 * @param budget shared tree-matching budget
 * @returns whether the caller may perform the comparison
 */
export function consumeSimilarityComparison(budget: SimilarityBudget): boolean {
  if (budget.remainingComparisons <= 0) {
    return false;
  }

  budget.remainingComparisons--;

  return true;
}

/**
 * computes n-gram similarity based on character trigram overlap
 *
 * uses jaccard index over character n-grams
 * @param params n-gram comparison inputs
 * @param params.textA first text to compare
 * @param params.textB second text to compare
 * @param params.n size of n-grams (default: 3 for trigrams)
 * @returns similarity score from 0 to 1
 */
export function computeNgramSimilarity(
  params: ComputeNgramSimilarityParams,
): number {
  const { textA, textB, n = DEFAULT_NGRAM_SIZE } = params;
  const ngramsA = generateNgrams(textA, n);
  const ngramsB = generateNgrams(textB, n);

  // handle empty n-gram sets
  if (ngramsA.size === 0 && ngramsB.size === 0) {
    return 1;
  }

  if (ngramsA.size === 0 || ngramsB.size === 0) {
    return 0;
  }

  const intersection = computeSetIntersectionSize(ngramsA, ngramsB);
  const union = ngramsA.size + ngramsB.size - intersection;

  return intersection / union;
}

/**
 * computes size of intersection between two sets
 * @param setA first set
 * @param setB second set
 * @returns number of elements in intersection
 */
export function computeSetIntersectionSize(
  setA: Set<string>,
  setB: Set<string>,
): number {
  let count = 0;

  // iterate over smaller set for efficiency
  const [smaller, larger] =
    setA.size <= setB.size ? [setA, setB] : [setB, setA];

  for (const item of smaller) {
    if (larger.has(item)) {
      count++;
    }
  }

  return count;
}

/**
 * tokenizes text into lowercase words
 * @param text text to tokenize
 * @returns set of lowercase tokens
 */
function tokenize(text: string): Set<string> {
  const words = text.toLowerCase().split(/\s+/);

  return new Set(words.filter((word) => word.length > 0));
}

/**
 * generates character n-grams from text
 * @param text text to process
 * @param size size of each n-gram
 * @returns set of n-gram strings
 */
function generateNgrams(text: string, size: number): Set<string> {
  const ngrams = new Set<string>();
  const normalized = text.toLowerCase();

  // need at least n characters for n-grams
  if (normalized.length < size) {
    return ngrams;
  }

  for (let index = 0; index <= normalized.length - size; index++) {
    ngrams.add(normalized.slice(index, index + size));
  }

  return ngrams;
}

/**
 * computes levenshtein edit distance using space-optimized DP
 *
 * uses two rows for space proportional to the shorter string
 * @param textA first string
 * @param textB second string
 * @returns edit distance (number of operations)
 */
function computeLevenshteinDistance(textA: string, textB: string): number {
  // ensure shorter string is used for row iteration (space optimization)
  const [shorter, longer] =
    textA.length <= textB.length ? [textA, textB] : [textB, textA];

  const shorterLength = shorter.length;
  const longerLength = longer.length;

  if (shorterLength === 0) {
    return longerLength;
  }

  let previousRow = Array.from(
    { length: shorterLength + 1 },
    (_, columnIndex) => columnIndex,
  );
  let currentRow = new Array<number>(shorterLength + 1);

  for (let rowIndex = 1; rowIndex <= longerLength; rowIndex++) {
    currentRow[0] = rowIndex;

    for (let columnIndex = 1; columnIndex <= shorterLength; columnIndex++) {
      const cost = shorter[columnIndex - 1] === longer[rowIndex - 1] ? 0 : 1;

      // DP rows are fully written before being read, so the fallbacks never apply
      currentRow[columnIndex] = Math.min(
        getRequiredRowValue(previousRow, columnIndex) + 1, // deletion
        getRequiredRowValue(currentRow, columnIndex - 1) + 1, // insertion
        getRequiredRowValue(previousRow, columnIndex - 1) + cost, // substitution
      );
    }

    [previousRow, currentRow] = [currentRow, previousRow];
  }

  return getRequiredRowValue(previousRow, shorterLength);
}

/**
 * returns one required value from a dense dynamic-programming row
 * @param row dense row produced by the Levenshtein loop
 * @param index initialized row index
 * @returns initialized row value
 */
function getRequiredRowValue(row: number[], index: number): number {
  const value = row[index];

  // the loop initializes every row index before any dependent read
  /* c8 ignore start */
  if (value === undefined) {
    throw new RangeError(`Missing Levenshtein row value at index ${index}.`);
  }
  /* c8 ignore stop */

  return value;
}
