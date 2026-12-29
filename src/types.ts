/**
 * MAF context/empty status characters (UCSC spec). Used on `i` lines (left/
 * right context of an aligned row) and `e` lines (status of a bridged/empty
 * row): C contiguous, I non-aligning bases between, N new chrom/scaffold, n
 * new chrom/scaffold but bridged, M missing data (Ns), T tandem duplication.
 */
export type MafStatus = 'C' | 'I' | 'N' | 'n' | 'M' | 'T'

/**
 * Left/right context for an aligned row, parsed from a MAF `i` line: how this
 * block's sequence relates to the same genome's in the adjacent blocks.
 */
export interface AlignmentContext {
  leftStatus?: MafStatus
  leftCount?: number
  rightStatus?: MafStatus
  rightCount?: number
}

/**
 * A genome with no aligning sequence in a block but whose flanking blocks are
 * bridged by a chain: a MAF `e` line.
 */
export interface EmptyRecord {
  /** Chromosome/contig name */
  srcRefName: string
  /** Start of the non-aligning region in the genome's own sequence */
  srcStart: number
  /** Size in bp of the non-aligning region */
  size: number
  /** +1/-1 */
  strand: number
  /** Total source sequence length */
  srcSize: number
  /** Relationship of this empty region to the flanking blocks */
  status: MafStatus
}

/** A half-open, 0-based span of one reference sequence. */
export interface RefRegion {
  refName: string
  start: number
  end: number
}
