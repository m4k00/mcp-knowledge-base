/**
 * Simple token count approximation.
 * Splits on whitespace and multiplies by 1.3 to account for sub-word tokens.
 */
export function countTokens(text: string): number {
  const wordCount = text.split(/\s+/).filter((w) => w.length > 0).length;
  return Math.ceil(wordCount * 1.3);
}
