import type { MafStatus } from './types.ts'

/** Every status MAF defines, in a fixed order callers may index into. */
export const MAF_STATUSES: readonly MafStatus[] = ['C', 'I', 'N', 'n', 'M', 'T']

const STATUS_BY_CHAR = new Map<string, MafStatus>(
  MAF_STATUSES.map(status => [status, status]),
)

/** The status a character names, or undefined for one MAF does not define. */
export function toMafStatus(s: unknown) {
  return typeof s === 'string' ? STATUS_BY_CHAR.get(s) : undefined
}
