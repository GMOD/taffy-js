import { scanBgzfBlocks, unzip } from '@gmod/bgzf-filehandle'

import { partitionPoint } from './binarySearch.ts'
import { parseTaiIndex, queryBlockSpan } from './taiIndex.ts'
import { NEWLINE, byteOffsetsOf } from './textLines.ts'

import type { ByteRange, IndexData } from './taiIndex.ts'
import type { RefRegion } from './types.ts'
import type { BgzfBlockInfo } from '@gmod/bgzf-filehandle'
import type { GenericFilehandle } from 'generic-filehandle2'

/** Decompressed text of a read, and the file-wide id of a block in it. */
export interface TaiSlice {
  text: string
  blockIdAt: (textOffset: number) => string
}

export async function readTaiIndex(
  filehandle: GenericFilehandle,
  sampleIds?: Set<string> | Promise<Set<string> | undefined>,
  signal?: AbortSignal,
) {
  const [text, ids] = await Promise.all([
    filehandle.readFile({ encoding: 'utf8', signal }),
    sampleIds,
  ])
  return { index: parseTaiIndex(text, ids), sampleIds: ids }
}

/**
 * Read from `start` to the end of the file, `first` bytes and then twice as
 * many each time, until a read comes back short.
 */
export async function readToEnd(
  file: Pick<GenericFilehandle, 'read'>,
  start: number,
  first: number,
  signal?: AbortSignal,
) {
  const parts: Uint8Array[] = []
  let at = start
  let step = first
  for (;;) {
    const bytes = await file.read(step, at, { signal })
    parts.push(bytes)
    at += bytes.length
    if (bytes.length < step) {
      break
    }
    step *= 2
  }
  const result = new Uint8Array(at - start)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

/**
 * Read the bytes a region occupies in a bgzf file with a `.tai`.
 *
 * The slice always ends at the span's `boundEntry` virtual offset when there is
 * one, wherever its bgzf block sits in the read. A TAF block has no terminator,
 * so the last block overlapping the query is complete only once the bounding
 * coordinate line arrives or the slice ends on a line break. Only the last
 * chromosome has no bound and reads to the end of the file. A bound whose bgzf
 * block is not in the read means the `.tai` does not match the file, and throws
 * rather than guess where to cut.
 *
 * Returns undefined when the chromosome is not in the index.
 */
export async function readTaiSlice(
  file: Pick<GenericFilehandle, 'read'>,
  index: IndexData,
  { refName, start, end }: RefRegion,
  { signal }: { signal?: AbortSignal } = {},
): Promise<TaiSlice | undefined> {
  const span = queryBlockSpan(index, refName, start, end)
  if (!span) {
    return undefined
  }
  const { firstEntry, boundEntry, startBlock, readLength, toEnd } = span

  const compressed = toEnd
    ? await readToEnd(file, startBlock, readLength, signal)
    : await file.read(readLength, startBlock, { signal })
  const buffer = await unzip(compressed)
  const blocks = scanBgzfBlocks(compressed, startBlock, Infinity)

  const starts = decompressedStarts(blocks)

  const startOffset = firstEntry.virtualOffset.dataPosition
  const endOffset = boundEntry
    ? boundOffset(boundEntry, blocks, starts, refName)
    : buffer.length

  // subarray (not slice) — TextDecoder.decode handles either, and subarray
  // avoids a Uint8Array copy of what can be a sizable chunk.
  const slice = buffer.subarray(startOffset, endOffset)
  const atFileEnd =
    endOffset === buffer.length && (toEnd || compressed.length < readLength)
  const bytes = atFileEnd ? endingInNewline(slice) : slice
  const text = new TextDecoder().decode(bytes)
  const virtualOffsetAt = virtualOffsetIds(
    blocks,
    starts,
    startBlock,
    startOffset,
  )
  const byteOffsetAt = byteOffsetsOf(text, bytes)
  return {
    text,
    blockIdAt: (textOffset: number) =>
      virtualOffsetAt(byteOffsetAt(textOffset)),
  }
}

function boundOffset(
  boundEntry: ByteRange,
  blocks: BgzfBlockInfo[],
  starts: number[],
  refName: string,
) {
  const { blockPosition, dataPosition } = boundEntry.virtualOffset
  const boundBlock = blocks.findIndex(
    block => block.filePosition === blockPosition,
  )
  if (boundBlock === -1) {
    throw new Error(
      `The .tai index does not match its alignment file: the read of ${refName} is bounded at the bgzf block at byte ${blockPosition}, which the file does not have`,
    )
  }
  return starts[boundBlock]! + dataPosition
}

/** Where each block's bytes start in the decompressed buffer. */
function decompressedStarts(blocks: BgzfBlockInfo[]) {
  const starts: number[] = []
  let decompressed = 0
  for (const block of blocks) {
    starts.push(decompressed)
    decompressed += block.decompressedSize
  }
  return starts
}

/** A block's id: the bgzf virtual offset it starts at. */
function virtualOffsetIds(
  blocks: BgzfBlockInfo[],
  starts: number[],
  startBlock: number,
  sliceStart: number,
) {
  return (offset: number) => {
    const at = sliceStart + offset
    const i = partitionPoint(0, starts.length, j => starts[j]! <= at) - 1
    const block = blocks[i]
    return block
      ? `${block.filePosition}-${at - starts[i]!}`
      : `${startBlock}-${at}`
  }
}

/**
 * The parsers drop a block whose last line has no newline, as a read cut it.
 * At the end of the file nothing cut it, so a file whose last line has none
 * gets one.
 */
function endingInNewline(slice: Uint8Array) {
  if (slice.length === 0 || slice.at(-1) === NEWLINE) {
    return slice
  }
  const ended = new Uint8Array(slice.length + 1)
  ended.set(slice)
  ended[slice.length] = NEWLINE
  return ended
}

/**
 * Byte budget for a region set from the `.tai` alone: exactly the `readLength`
 * {@link readTaiSlice} passes to `file.read`, through the same
 * `queryBlockSpan`, or its first step for a read to the end of the file. No
 * block download. A chromosome absent from the index resolves no span and so
 * costs nothing, which is the only case reporting 0.
 */
export function taiRegionByteSize(index: IndexData, regions: RefRegion[]) {
  let bytes = 0
  for (const region of regions) {
    const span = queryBlockSpan(index, region.refName, region.start, region.end)
    if (span) {
      bytes += span.readLength
    }
  }
  return bytes
}
