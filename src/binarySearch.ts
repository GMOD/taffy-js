/**
 * The first index in `[lo, hi)` for which `isBefore` is false, given that it
 * is true for a prefix of the range and false after.
 */
export function partitionPoint(
  lo: number,
  hi: number,
  isBefore: (i: number) => boolean,
) {
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (isBefore(mid)) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  return lo
}
