import type { AlignmentContext, EmptyRecord } from './types.ts'

/**
 * Where a reader writes a region's blocks: a block, then its rows in the order
 * an object keyed by sample id would list them, then its empties. No object is
 * built per block or per row, so a caller packing typed arrays pays for nothing
 * it does not keep. Every sequence is `text.slice(from, to)`, left for the
 * caller to slice or not. `refSampleId` is the row the block's reference
 * sequence is, or undefined where the sample set leaves it no row.
 */
export interface MafBlockSink {
  startBlock(
    id: string,
    start: number,
    end: number,
    ref: string,
    refFrom: number,
    refTo: number,
    refSampleId: string | undefined,
  ): void
  addRow(
    sampleId: string,
    text: string,
    from: number,
    to: number,
    srcRefName: string,
    srcStart: number,
    strand: number,
    srcSize: number,
    context: AlignmentContext | undefined,
  ): void
  addEmpty(sampleId: string, empty: EmptyRecord): void
  /** Told once, after the blocks, that no source in them is a listed sample. */
  noteUnmatched?(message: string): void
}
