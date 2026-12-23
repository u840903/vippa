/** `v.toFixed(d)` without trailing zeros and never `-0`. */
export function trimmed(v: number, d: number): string {
  let s = v.toFixed(d);
  if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}
