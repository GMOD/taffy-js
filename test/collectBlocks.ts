// Blocks as plain objects, for tests that assert on a parse.
import {
  MafStanzaReader,
  readMafBlocks,
  readTafBlock,
  readTafSlice,
} from '../src/index.ts'

import type {
  AlignmentBlock,
  AlignmentContext,
  EmptyRecord,
  MafBlockSink,
  SourceResolver,
} from '../src/index.ts'

export interface ParsedRow {
  srcRefName: string
  srcStart: number
  seq: string
  strand: number
  srcSize: number
  context?: AlignmentContext
}

export interface ParsedBlock {
  uniqueId: string
  refSrc: string
  refSampleId: string | undefined
  start: number
  end: number
  seq: string
  alignments: Record<string, ParsedRow>
  empties: Record<string, EmptyRecord>
}

export class ObjectSink implements MafBlockSink {
  blocks: ParsedBlock[] = []
  unmatched: string | undefined

  startBlock(
    uniqueId: string,
    start: number,
    end: number,
    ref: string,
    from: number,
    to: number,
    refSampleId: string | undefined,
  ) {
    this.blocks.push({
      uniqueId,
      refSrc: '',
      refSampleId,
      start,
      end,
      seq: ref.slice(from, to),
      alignments: {},
      empties: {},
    })
  }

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
  ) {
    this.blocks.at(-1)!.alignments[sampleId] = {
      srcRefName,
      srcStart,
      seq: text.slice(from, to),
      strand,
      srcSize,
      ...(context ? { context } : {}),
    }
  }

  addEmpty(sampleId: string, empty: EmptyRecord) {
    this.blocks.at(-1)!.empties[sampleId] = empty
  }

  noteUnmatched(message: string) {
    this.unmatched = message
  }
}

export function readerOf(resolve: SourceResolver) {
  return new MafStanzaReader({ resolve, reportUnmatched: () => undefined })
}

function collectBlocks(
  read: (sink: MafBlockSink, keep: (refSrc: string) => boolean) => void,
) {
  const refSrcs: string[] = []
  const sink = new ObjectSink()
  read(sink, refSrc => {
    refSrcs.push(refSrc)
    return true
  })
  return sink.blocks.map((b, i) => ({ ...b, refSrc: refSrcs[i]! }))
}

export function mafBlocksOf(text: string, resolve: SourceResolver) {
  const reader = readerOf(resolve)
  return collectBlocks((sink, keep) => {
    readMafBlocks(text, offset => `${offset}`, reader, sink, keep)
  })
}

/** A finalized TAF block, or undefined where it has no rows. */
export function tafBlockOf(block: AlignmentBlock, resolve: SourceResolver) {
  const reader = readerOf(resolve)
  return collectBlocks((sink, keep) => {
    const [reference] = block.rows
    if (reference && keep(reference.sequenceName)) {
      readTafBlock(block, reader, sink, 'block')
    }
  })[0]
}

/** The blocks of a TAF slice, every one kept. */
export function tafSliceBlocksOf(
  bytes: Uint8Array,
  runLengthEncodeBases: boolean,
  resolve: SourceResolver,
) {
  const reader = readerOf(resolve)
  return collectBlocks((sink, keep) => {
    readTafSlice(
      {
        text: new TextDecoder().decode(bytes),
        blockIdAt: offset => `${offset}`,
      },
      runLengthEncodeBases,
      reader,
      sink,
      keep,
      () => false,
    )
  })
}
