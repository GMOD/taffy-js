import { unzip } from '@gmod/bgzf-filehandle'

import { collectInto } from './collectBlocks.ts'
import { readMafBlocks } from './mafParsing.ts'
import { MafStanzaReader } from './mafStanzaReader.ts'
import { makeSourceResolver } from './sourceNames.ts'
import { readTafSlice } from './tafParsing.ts'
import { makeRefNameFilter } from './taiIndex.ts'
import { readTaiIndex, readTaiSlice, taiRegionByteSize } from './taiSlice.ts'
import { NEWLINE } from './textLines.ts'

import type { MafBlock } from './collectBlocks.ts'
import type { MafBlockSink } from './mafBlockSink.ts'
import type { KeepBlock, PastQuery } from './mafStanzaReader.ts'
import type { IndexData } from './taiIndex.ts'
import type { TaiSlice } from './taiSlice.ts'
import type { RefRegion } from './types.ts'
import type { GenericFilehandle } from 'generic-filehandle2'

export interface OpenArgs {
  /** The bgzip-compressed MAF or TAF. */
  filehandle: GenericFilehandle
  /** Its `.tai`, as `taffy index` writes it. */
  taiFilehandle: GenericFilehandle
  /**
   * The genomes to read, by the name each has before its sequence name in the
   * file (`hg38` of `hg38.chr1`). Every genome is read when unset, and names
   * are split by `parseAssemblyAndRefName`.
   */
  sampleIds?: Set<string> | Promise<Set<string> | undefined>
  signal?: AbortSignal
}

interface ReadOpts {
  signal?: AbortSignal
}

type ParseSlice = (
  slice: TaiSlice,
  reader: MafStanzaReader,
  sink: MafBlockSink,
  keep: KeepBlock,
  pastQuery: PastQuery,
) => void

/**
 * A bgzip MAF or TAF whose `.tai` has been read, from {@link openMaf} or
 * {@link openTaf}. The index maps reference coordinates to bgzf virtual offsets
 * and does not care which text is inside, so only the parse differs.
 */
export class TaiFile {
  readonly index: IndexData
  private filehandle: GenericFilehandle
  private sampleIds: Set<string> | undefined
  private parse: ParseSlice

  constructor(args: {
    filehandle: GenericFilehandle
    index: IndexData
    sampleIds: Set<string> | undefined
    parse: ParseSlice
  }) {
    this.filehandle = args.filehandle
    this.index = args.index
    this.sampleIds = args.sampleIds
    this.parse = args.parse
  }

  /** The reference sequences the index covers, in file order. */
  getRefNames() {
    return [...this.index.keys()]
  }

  /** The compressed bytes reading `regions` downloads, from the index alone. */
  estimatedBytes(regions: RefRegion[]) {
    return taiRegionByteSize(this.index, regions)
  }

  /** The blocks overlapping `query` as plain objects, in file order. */
  async getBlocks(query: RefRegion, opts?: ReadOpts) {
    const blocks: MafBlock[] = []
    await this.readBlocks(query, collectInto(blocks), opts)
    return blocks
  }

  /**
   * The blocks overlapping `query` into `sink`, in file order: what
   * {@link getBlocks} reads, with no object built per block or row.
   */
  async readBlocks(query: RefRegion, sink: MafBlockSink, opts?: ReadOpts) {
    const slice = await this.readSlice(query, opts)
    opts?.signal?.throwIfAborted()
    if (slice) {
      this.parseSlice(slice, query, sink)
    }
  }

  /**
   * The download and unzip half of {@link readBlocks}, or undefined where the
   * index has no such reference sequence.
   */
  readSlice(query: RefRegion, opts?: ReadOpts) {
    return readTaiSlice(this.filehandle, this.index, query, opts)
  }

  /**
   * The synchronous half. A slice holds more than the query: it starts at a
   * sparse index entry, and blocks of another chromosome can overlap the query
   * numerically.
   */
  parseSlice(slice: TaiSlice, query: RefRegion, sink: MafBlockSink) {
    const reader = new MafStanzaReader(makeSourceResolver(this.sampleIds))
    const onQueriedRefName = makeRefNameFilter(query.refName, this.sampleIds)
    this.parse(
      slice,
      reader,
      sink,
      (refSrc, start, end) =>
        blockOverlaps(start, end, query) && onQueriedRefName(refSrc),
      (refSrc, start) => start >= query.end && onQueriedRefName(refSrc),
    )
    reader.reportUnmatched(sink)
  }
}

/** Open a `.maf.gz` with a `.tai`. */
export async function openMaf({
  filehandle,
  taiFilehandle,
  sampleIds,
  signal,
}: OpenArgs) {
  const tai = await readTaiIndex(taiFilehandle, sampleIds, signal)
  return new TaiFile({
    filehandle,
    ...tai,
    parse: ({ text, blockIdAt }, reader, sink, keep) => {
      readMafBlocks(text, blockIdAt, reader, sink, keep)
    },
  })
}

/** Open a `.taf.gz` with a `.tai`, run-length encoded or not. */
export async function openTaf({
  filehandle,
  taiFilehandle,
  sampleIds,
  signal,
}: OpenArgs) {
  const [tai, runLengthEncodeBases] = await Promise.all([
    readTaiIndex(taiFilehandle, sampleIds, signal),
    readRunLengthEncoded(filehandle, signal),
  ])
  return new TaiFile({
    filehandle,
    ...tai,
    parse: (slice, reader, sink, keep, pastQuery) => {
      readTafSlice(slice, runLengthEncodeBases, reader, sink, keep, pastQuery)
    },
  })
}

/**
 * Whether a TAF's bases are run-length encoded, from its `#taf` header line. A
 * TAF may carry no header, and is then not encoded. A failed read rejects: read
 * as "not encoded", `A 3 T 2` would come out as sequence.
 */
export async function readRunLengthEncoded(
  filehandle: GenericFilehandle,
  signal?: AbortSignal,
) {
  // One bgzf block is at most 64KiB compressed, so this always spans a whole
  // one; `unzip` decodes the complete blocks and ignores the partial tail.
  const buffer = await unzip(await filehandle.read(65536, 0, { signal }))
  const firstLineEnd = buffer.indexOf(NEWLINE)
  const firstLine = new TextDecoder().decode(
    firstLineEnd === -1 ? buffer : buffer.subarray(0, firstLineEnd),
  )
  return (
    firstLine.startsWith('#taf') &&
    firstLine.includes('run_length_encode_bases:1')
  )
}

/**
 * A block overlaps the query. A block spanning no reference base, a TAF run of
 * insertion columns, sits at one interbase position; the region starting there
 * keeps it, so a seam between two regions hands it to exactly one.
 */
export function blockOverlaps(
  start: number,
  end: number,
  query: { start: number; end: number },
) {
  return (
    (start === end ? start >= query.start : end > query.start) &&
    start < query.end
  )
}
