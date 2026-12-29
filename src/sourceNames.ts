import type { MafBlockSink } from './mafBlockSink.ts'

export interface ParsedAssemblyName {
  assemblyName: string
  refName: string
}

/**
 * A PanSN source token (`sample#haplotype#contig`) split into the row it names
 * and the contig within it, or undefined when the token isn't PanSN.
 *
 * The haplotype stays part of the row, not the contig: two haplotypes of one
 * sample are two distinct sequences in the alignment, so collapsing them onto
 * `sample` makes them the same key in the per-block `alignments` record and the
 * second silently overwrites the first — a diploid assembly would lose half its
 * rows. `refName` becomes the contig, which is what color-by-source-chromosome and
 * the inversion consensus key on.
 *
 * A contig containing `#` keeps it: only the first two fields are the row.
 */
function splitPanSn(token: string): ParsedAssemblyName | undefined {
  const first = token.indexOf('#')
  if (first === -1) {
    return undefined
  }
  const second = token.indexOf('#', first + 1)
  // `sample#contig` (no haplotype field) is tolerated as the two-field form
  const cut = second === -1 ? first : second
  return { assemblyName: token.slice(0, cut), refName: token.slice(cut + 1) }
}

/**
 * A bare RefSeq (`NC_000001.11`) or GenBank (`CM000663.2`, `AE014134.6`,
 * `JAHKSE010000001.1`) accession's trailing `.<digits>` is its version, not a
 * chromosome. GenBank's letter-digit shapes (1+5, 2+6, 2+8, 4-6 letters + 8-10
 * digits) are none a sample id takes (`NA12878` and `HG00438` are 2+5).
 */
const VERSIONED_ACCESSION_REGEX =
  /^(?:[A-Z]{2,3}_\d{4,}|[A-Z]\d{5}|[A-Z]{2}\d{6}|[A-Z]{2}\d{8}|[A-Z]{4,6}\d{8,10})\.\d+$/

/**
 * Split a `genome.sequence` source token when there is no sample set to resolve
 * it against.
 *
 * Handles multiple formats:
 * - `sample#haplotype#contig` (PanSN): assemblyName is `sample#haplotype`, chr
 *   is the contig — see `splitPanSn`
 * - A bare versioned accession (`NC_000001.11`): the whole token is the
 *   sequence, chr is empty — see `VERSIONED_ACCESSION_REGEX`
 * - Single string with no separators: assemblyName is the entire string, chr is
 *   empty
 * - `assembly.chr`: Single dot separates assembly name from refName
 * - `assembly.version.chr`: Two dots where middle part is numeric (version number)
 *   - assemblyName includes the version (e.g., "hg38.1" from "hg38.1.chr1")
 * - `assembly.chr.more`: Two dots where middle part is non-numeric
 *   - assemblyName is first part, chr includes rest (e.g., "mm10" and "chr1.random")
 *
 * `matchSampleId` remains preferred whenever a sample set exists — it resolves
 * exactly instead of heuristically.
 */
export function parseAssemblyAndRefName(
  sourceName: string,
): ParsedAssemblyName {
  const panSn = splitPanSn(sourceName)
  if (panSn) {
    return panSn
  }
  if (VERSIONED_ACCESSION_REGEX.test(sourceName)) {
    return {
      assemblyName: sourceName,
      refName: '',
    }
  }
  const firstDotIndex = sourceName.indexOf('.')
  if (firstDotIndex === -1) {
    return {
      assemblyName: sourceName,
      refName: '',
    }
  }

  const secondDotIndex = sourceName.indexOf('.', firstDotIndex + 1)
  if (secondDotIndex === -1) {
    return {
      assemblyName: sourceName.slice(0, firstDotIndex),
      refName: sourceName.slice(firstDotIndex + 1),
    }
  }

  const secondPart = sourceName.slice(firstDotIndex + 1, secondDotIndex)
  // A version segment is a plain run of digits; `/^\d+$/` avoids the unary-`+`
  // coercion accepting `0x1f`, `1e3`, `Infinity`, or whitespace-padded numbers.
  const isNumeric = /^\d+$/.test(secondPart)

  if (isNumeric) {
    return {
      assemblyName: sourceName.slice(0, secondDotIndex),
      refName: sourceName.slice(secondDotIndex + 1),
    }
  }

  return {
    assemblyName: sourceName.slice(0, firstDotIndex),
    refName: sourceName.slice(firstDotIndex + 1),
  }
}

// The characters a source token puts between its genome and its sequence: `.`
// in UCSC/HAL naming, `#` in PanSN. Both are separators in the same position, so
// the prefix walk below treats them alike rather than the walk existing twice.
const SOURCE_SEPARATORS = new Set(['.', '#'])

/**
 * Resolve a `genome.sequence` source token against a known sample set by its
 * longest separator-bounded prefix (or the whole token). The genome can itself
 * contain separators — a `.1`/`.2` haplotype (`Species1.1.chr3`), a PanSN
 * haplotype field (`HG002#1#chr1`) — so a fixed split position is ambiguous and
 * the known set removes the guess. `Species1.1` beats `Species1` when both are
 * present, and `HG002#1` beats `HG002`.
 *
 * Still exact: every candidate has to *be* an id the config listed, so widening
 * the separator set can only resolve tokens that previously resolved to nothing,
 * or resolve one to a longer id the user explicitly asked for. It never guesses
 * a genome.
 *
 * Returns undefined when no sample matches, so callers skip that token.
 */
export function matchSampleId(
  token: string,
  sampleIds: Set<string>,
): ParsedAssemblyName | undefined {
  if (sampleIds.has(token)) {
    return { assemblyName: token, refName: '' }
  }
  // Right to left, so the longest (most specific) prefix wins.
  for (let i = token.length - 1; i > 0; i--) {
    if (SOURCE_SEPARATORS.has(token[i]!)) {
      const candidate = token.slice(0, i)
      if (sampleIds.has(candidate)) {
        return { assemblyName: candidate, refName: token.slice(i + 1) }
      }
    }
  }
  return undefined
}

/** How many of each side to name in the "nothing matched" diagnostic. */
const REPORT_SOURCES = 3
const REPORT_IDS = 5

function quoteList(values: Iterable<string>, limit: number, total: number) {
  const shown = [...values].slice(0, limit).map(v => JSON.stringify(v))
  return total > shown.length
    ? `${shown.join(', ')} (+${total - shown.length} more)`
    : shown.join(', ')
}

/**
 * Resolve a `genome.sequence` source token to its sample: `matchSampleId`
 * against a known set, `parseAssemblyAndRefName` when there is none.
 *
 * A row whose token matches no sample is dropped, which is normal: listing five
 * species of a thirty-way is how you ask for five rows. Nothing in a whole
 * region resolving may mean the ids do not describe this file at all, so
 * `reportUnmatched` tells the sink in that case alone. It also happens where the
 * chosen species do not align in the region.
 */
export function makeSourceResolver(sampleIds?: Set<string>) {
  const unmatched = new Set<string>()
  let matched = 0
  let seen = 0
  // A region has a couple dozen distinct tokens and tens of thousands of rows,
  // so `matched` and `seen` count tokens.
  const cache = new Map<string, ParsedAssemblyName | undefined>()
  return {
    resolve: (token: string): ParsedAssemblyName | undefined => {
      // undefined is a cached answer, and the usual one for a filtered-out row
      if (cache.has(token)) {
        return cache.get(token)
      }
      let parsed: ParsedAssemblyName | undefined
      if (sampleIds) {
        parsed = matchSampleId(token, sampleIds)
        if (parsed) {
          matched++
        } else {
          seen++
          if (unmatched.size < REPORT_SOURCES) {
            unmatched.add(token)
          }
        }
      } else {
        parsed = parseAssemblyAndRefName(token)
      }
      cache.set(token, parsed)
      return parsed
    },
    reportUnmatched: (sink: Pick<MafBlockSink, 'noteUnmatched'>) => {
      if (sampleIds && matched === 0 && seen > 0) {
        sink.noteUnmatched?.(
          `None of the track's ${sampleIds.size} listed species align here. If they should, check their names: ` +
            `the file has ${quoteList(unmatched, REPORT_SOURCES, seen)} and the track lists ${quoteList(sampleIds, REPORT_IDS, sampleIds.size)}. ` +
            'A listed name must match up to a dot, as "hg38" matches "hg38.chr1".',
        )
      }
    },
  }
}

/** The resolving half of `makeSourceResolver`, as the parsers take it. */
export type SourceResolver = ReturnType<typeof makeSourceResolver>['resolve']
