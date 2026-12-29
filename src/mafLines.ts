import { toMafStatus } from './mafStatus.ts'
import { parseStrand } from './strand.ts'

import type { SourceResolver } from './sourceNames.ts'
import type { AlignmentContext, EmptyRecord } from './types.ts'

/**
 * The line grammar of a MAF stanza, shared by the two readers of it: bigMaf
 * packs the lines `;`-joined into one bigBed field, a bgzip MAF holds them
 * newline-separated in the file itself (`readMafBlocks`).
 * Only the framing differs — `a` lines and blank-line terminators exist in the
 * file and not in the packed field — so the framing stays with each reader and
 * the per-line field parsing lives here.
 */

/** Any run of whitespace: UCSC's MAF is space-aligned, taffy/Cactus (and so
 *  HPRC's) is tab-separated, and bigMaf's packed field is single-spaced. */
const WHITESPACE_REGEX = /\s+/

/**
 * `s src start size strand srcSize text` — one aligned row. `src` is the
 * unresolved source token (`genome.chr`), because the *first* `s` line fixes the
 * block's genomic extent whether or not the sample filter keeps its row.
 */
export interface MafSourceLine {
  src: string
  start: number
  size: number
  strand: number
  srcSize: number
  seq: string
}

/** Where {@link applyMafLine} files a line's row, by resolved sample id. */
export interface MafLineTarget {
  row(sampleId: string, srcRefName: string, line: MafSourceLine): void
  context(sampleId: string, context: AlignmentContext): void
  empty(sampleId: string, empty: EmptyRecord): void
}

/**
 * Apply one MAF line to `out`, returning the parsed `s` line when it was one.
 *
 * The return value is the reference hook: a caller takes the block's extent from
 * the first `s` line it sees, and gets it here *before* `resolve` runs, so a
 * reference filtered out of the sample set still positions the block.
 *
 * Line types other than `s`/`i`/`e` (`q`, `a`, `#`, blank) are ignored. A malformed line is skipped rather than
 * half-applied: `s` needs all seven fields, `e` needs a recognized status
 * character, and `i` needs a row already in `alignments` to attach to.
 */
export function applyMafLine(
  line: string,
  resolve: SourceResolver,
  out: MafLineTarget,
): MafSourceLine | undefined {
  const trimmed = line.trim()
  const type = trimmed[0]
  if (type !== 's' && type !== 'i' && type !== 'e') {
    return undefined
  }
  const parts = trimmed.split(WHITESPACE_REGEX)
  const src = parts[1]
  if (src === undefined) {
    return undefined
  }
  if (type === 's') {
    const seq = parts[6]
    if (seq === undefined) {
      // a byte-range read cuts its last line mid-field
      return undefined
    }
    const parsed: MafSourceLine = {
      src,
      start: Number.parseInt(parts[2]!, 10),
      size: Number.parseInt(parts[3]!, 10),
      strand: parseStrand(parts[4]),
      srcSize: Number.parseInt(parts[5]!, 10),
      seq,
    }
    const resolved = resolve(src)
    if (resolved?.assemblyName) {
      out.row(resolved.assemblyName, resolved.refName, parsed)
    }
    return parsed
  }
  if (type === 'i') {
    // i src leftStatus leftCount rightStatus rightCount: context for the row it
    // names, which need not be the last `s` line
    const assemblyName = resolve(src)?.assemblyName
    if (assemblyName) {
      out.context(assemblyName, {
        leftStatus: toMafStatus(parts[2]),
        leftCount: Number.parseInt(parts[3]!, 10),
        rightStatus: toMafStatus(parts[4]),
        rightCount: Number.parseInt(parts[5]!, 10),
      })
    }
    return undefined
  }
  // e src start size strand srcSize status
  const status = toMafStatus(parts[6])
  const resolved = resolve(src)
  if (resolved?.assemblyName && status) {
    out.empty(resolved.assemblyName, {
      srcRefName: resolved.refName,
      srcStart: Number.parseInt(parts[2]!, 10),
      size: Number.parseInt(parts[3]!, 10),
      strand: parseStrand(parts[4]),
      srcSize: Number.parseInt(parts[5]!, 10),
      status,
    })
  }
  return undefined
}
