/** Does the word end in a final consonant (받침)? Non-Hangul endings count as none. */
export function hasBatchim(word: string): boolean {
  const code = word.charCodeAt(word.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/** Attach the right particle: josa('콩이', '이', '가') → '콩이가', josa('집', '이', '가') → '집이'. */
export function josa(word: string, withBatchim: string, without: string): string {
  return word + (hasBatchim(word) ? withBatchim : without);
}
