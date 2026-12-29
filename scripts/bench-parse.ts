// What parsing a decompressed `.tai` slice costs where most of its blocks fall
// outside the query, as a read before a narrow query does.
//
//   pnpm bench:parse                          this tree's src/
//   pnpm bench:parse ../old/esm/index.js      against another build of it
//
// The other build has to hand over the same blocks. Arms alternate with a full
// collection before each, and the MIN across rounds is the number.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import * as here from '../src/index.ts'
import { mafSliceText, sliceQuery, tafSliceText } from './sliceFixture.ts'

import type { MafBlockSink } from '../src/index.ts'
import type { TaiSliceSpec } from './sliceFixture.ts'

const ROUNDS = 20
const SHAPES: Record<string, TaiSliceSpec> = {
  '26 species, 4000 blocks of 20 columns': {
    species: 26,
    columns: 20,
    blocks: 4000,
    spacing: 30,
    queryBlocks: [1900, 2100],
    seed: 1,
  },
  '470 species, 600 blocks of 60 columns': {
    species: 470,
    columns: 60,
    blocks: 600,
    spacing: 80,
    queryBlocks: [285, 315],
    seed: 2,
  },
}

type Api = typeof here
type Format = 'maf' | 'taf'

function parse(
  api: Api,
  format: Format,
  text: string,
  query: ReturnType<typeof sliceQuery>,
  sink: MafBlockSink,
) {
  const reader = new api.MafStanzaReader(api.makeSourceResolver())
  const onRefName = api.makeRefNameFilter(query.refName)
  const blockIdAt = (offset: number) => String(offset)
  const keep = (refSrc: string, start: number, end: number) =>
    api.blockOverlaps(start, end, query) && onRefName(refSrc)
  if (format === 'maf') {
    api.readMafBlocks(text, blockIdAt, reader, sink, keep)
  } else {
    api.readTafSlice(
      { text, blockIdAt },
      false,
      reader,
      sink,
      keep,
      (refSrc, start) => start >= query.end && onRefName(refSrc),
    )
  }
}

/** Counts what it is handed, so the timed read pays next to nothing for it. */
function countingSink() {
  const counts = { rows: 0, bases: 0 }
  const sink: MafBlockSink = {
    startBlock: () => undefined,
    addRow: (_sampleId, _text, from, to) => {
      counts.rows++
      counts.bases += to - from
    },
    addEmpty: () => undefined,
  }
  return { counts, sink }
}

/** Everything a parse hands over, as text two arms can compare. */
function recorded(
  api: Api,
  format: Format,
  text: string,
  query: ReturnType<typeof sliceQuery>,
) {
  const lines: string[] = []
  parse(api, format, text, query, {
    startBlock: (id, start, end, ref, from, to, refSampleId) => {
      lines.push(
        JSON.stringify([id, start, end, ref.slice(from, to), refSampleId]),
      )
    },
    addRow: (sampleId, seq, from, to, ...rest) => {
      lines.push(JSON.stringify([sampleId, seq.slice(from, to), ...rest]))
    },
    addEmpty: (sampleId, empty) => {
      lines.push(JSON.stringify([sampleId, empty]))
    },
  })
  return lines.join('\n')
}

const other = process.argv[2]
const arms: Record<string, Api> = { 'this tree': here }
if (other) {
  arms[other] = (await import(pathToFileURL(resolve(other)).href)) as Api
}

for (const [shape, spec] of Object.entries(SHAPES)) {
  const query = sliceQuery(spec)
  for (const format of ['maf', 'taf'] as const) {
    const text = format === 'maf' ? mafSliceText(spec) : tafSliceText(spec)
    const outputs = Object.values(arms).map(api =>
      recorded(api, format, text, query),
    )
    if (new Set(outputs).size > 1) {
      throw new Error(`${format}, ${shape}: the two builds emit other blocks`)
    }
    const best = new Map<string, number>()
    for (let round = 0; round < ROUNDS; round++) {
      for (const [name, api] of Object.entries(arms)) {
        const { sink } = countingSink()
        globalThis.gc?.()
        const t = performance.now()
        parse(api, format, text, query, sink)
        best.set(
          name,
          Math.min(best.get(name) ?? Infinity, performance.now() - t),
        )
      }
    }
    console.log(`${format}, ${shape}`)
    for (const [name, ms] of best) {
      console.log(`  ${ms.toFixed(2)}ms  ${name}`)
    }
  }
}
