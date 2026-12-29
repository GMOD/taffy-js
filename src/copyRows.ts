/**
 * A block can hold several rows of one sample: Cactus writes one per copy of a
 * duplicated segment, so HPRC's MAF gives a haplotype up to eight rows in a
 * block at the amylase locus. The first keeps the sample's id and each later
 * one becomes `sample~2`, `sample~3` in file order, which keeps a copy on the
 * same row from block to block (99.4% at amylase).
 */
const COPY_REGEX = /^(.+)~(\d+)$/

function copyRowId(sampleId: string, copy: number) {
  return `${sampleId}~${copy}`
}

/** The sample a copy row belongs to, or undefined for a sample's own row. */
export function copyParent(rowId: string) {
  return COPY_REGEX.exec(rowId)?.[1]
}

/** `sampleId`, or its first copy id `taken` does not hold this block. */
export function freeRowId(sampleId: string, taken: (id: string) => boolean) {
  if (!taken(sampleId)) {
    return sampleId
  }
  let copy = 2
  while (taken(copyRowId(sampleId, copy))) {
    copy++
  }
  return copyRowId(sampleId, copy)
}

/**
 * `rows` with each copy row moved after its sample and that sample's earlier
 * copies; a copy whose sample is not a row keeps its place.
 */
