import type { MafBlockSink } from './mafBlockSink.ts'
import type { AlignmentContext, EmptyRecord } from './types.ts'

/** One genome's aligned sequence in a {@link MafBlock}. */
export interface MafRow {
  /** Genome name; further rows of a genome in a block are `name~2`, `name~3` */
  sampleId: string
  /** Chromosome/contig name in the source genome */
  srcRefName: string
  /** Start as in MAF: on the reverse complement when `strand` is -1 */
  srcStart: number
  /** +1/-1 */
  strand: number
  /** Total source sequence length */
  srcSize: number
  /** The aligned sequence, gaps included */
  seq: string
  /** The row's MAF `i` line, if it has one */
  context: AlignmentContext | undefined
}

/** An alignment block as a plain object. */
export interface MafBlock {
  /** The same in every read that returns the block */
  id: string
  /** Reference coordinates, 0-based and half-open, on the forward strand */
  start: number
  end: number
  /** The reference sequence, gaps included */
  refSeq: string
  /** The reference's row, or undefined where `sampleIds` leaves it out */
  refSampleId: string | undefined
  rows: MafRow[]
  /** The block's MAF `e` lines: genomes with no aligned sequence in it */
  empties: (EmptyRecord & { sampleId: string })[]
}

/** A sink that appends each block it is given to `blocks`. */
export function collectInto(blocks: MafBlock[]): MafBlockSink {
  let rows: MafBlock['rows'] = []
  let empties: MafBlock['empties'] = []
  return {
    startBlock(id, start, end, ref, refFrom, refTo, refSampleId) {
      rows = []
      empties = []
      blocks.push({
        id,
        start,
        end,
        refSeq: ref.slice(refFrom, refTo),
        refSampleId,
        rows,
        empties,
      })
    },
    addRow(
      sampleId,
      text,
      from,
      to,
      srcRefName,
      srcStart,
      strand,
      srcSize,
      context,
    ) {
      rows.push({
        sampleId,
        srcRefName,
        srcStart,
        strand,
        srcSize,
        seq: text.slice(from, to),
        context,
      })
    },
    addEmpty(sampleId, empty) {
      empties.push({ sampleId, ...empty })
    },
  }
}
