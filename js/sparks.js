// Sparks (rule 3, 10.1). Takes no time value at all (rule 1): the same answer gives the same sparks at 1 s and at 10 s.
// Stored in halves (sparks2). Nothing is ever subtracted.
export function sparksFor({ kind, firstTryRight, peek, type, mode }) {
  if (mode && mode !== 'level') return 0;           // warm-up and test-out: 0
  if (kind !== 'planned' || !firstTryRight) return 0; // returns, spacers, checks and misses: 0
  if (!peek) return 2;                                // unaided first-try right: 1 spark
  return type === 'rule' ? 1 : 0;                     // rule-word Peek: half; memory or Rule-Breaker Peek: 0
}
export const fmtSparks = (s2) => (s2 % 2 ? `${(s2 - 1) / 2 ? (s2 - 1) / 2 : ''}\u00bd` : String(s2 / 2));
