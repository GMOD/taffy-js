import { LocalFile } from 'generic-filehandle2'
import { describe, expect, test } from 'vitest'

import { openMaf, openTaf } from '../src/index.ts'
import { revcom } from '../src/revcom.ts'
import { BGZF_EOF, bgzfBlock } from './bgzf.ts'
import { ObjectSink } from './collectBlocks.ts'

import type { TaiFile } from '../src/index.ts'
import type { GenericFilehandle } from 'generic-filehandle2'

const local = (name: string) => ({
  filehandle: new LocalFile(`test/data/${name}`),
  taiFilehandle: new LocalFile(`test/data/${name}.tai`),
})

/** A file held in memory; only the methods a read uses. */
function memory(bytes: Uint8Array) {
  return {
    read: (length: number, position: number) =>
      Promise.resolve(
        Uint8Array.from(bytes.subarray(position, position + length)),
      ),
    readFile: () => Promise.resolve(new TextDecoder().decode(bytes)),
  } as unknown as GenericFilehandle
}

async function blocksOf(
  file: TaiFile,
  refName: string,
  start: number,
  end: number,
) {
  const sink = new ObjectSink()
  await file.readBlocks({ refName, start, end }, sink)
  return sink
}

describe('openMaf', () => {
  test('reads the blocks overlapping a region', async () => {
    const file = await openMaf(local('stanzas.maf.gz'))
    expect(file.getRefNames()).toEqual(['chr1', 'chr2'])
    const { blocks } = await blocksOf(file, 'chr1', 0, 5000)
    expect(blocks).toHaveLength(4)
    const { blocks: one } = await blocksOf(
      file,
      'chr1',
      blocks[1]!.start,
      blocks[1]!.end,
    )
    expect(one.map(b => b.uniqueId)).toEqual([blocks[1]!.uniqueId])
  })

  test('a last line with no newline at the end of the file is whole', async () => {
    const whole = await openMaf(local('stanzas.maf.gz'))
    const cut = await openMaf(local('stanzasNoFinalNewline.maf.gz'))
    expect((await blocksOf(cut, 'chr1', 0, 5000)).blocks).toEqual(
      (await blocksOf(whole, 'chr1', 0, 5000)).blocks,
    )
  })

  test('a chromosome the index lacks has no blocks and costs nothing', async () => {
    const file = await openMaf(local('stanzas.maf.gz'))
    const query = { refName: 'nope', start: 0, end: 5000 }
    expect((await blocksOf(file, 'nope', 0, 5000)).blocks).toEqual([])
    expect(file.estimatedBytes([query])).toBe(0)
    expect(
      file.estimatedBytes([{ refName: 'chr1', start: 0, end: 10 }]),
    ).toBeGreaterThan(0)
  })

  test('says when no listed sample is in the file', async () => {
    const file = await openMaf({
      ...local('stanzas.maf.gz'),
      sampleIds: new Set(['notAGenome']),
    })
    const { blocks, unmatched } = await blocksOf(file, 'chr1', 0, 5000)
    expect(blocks.every(b => Object.keys(b.alignments).length === 0)).toBe(true)
    expect(unmatched).toMatch(/notAGenome/)
  })
})

describe('openTaf', () => {
  test('stops at the next contig, whose coordinates overlap', async () => {
    const file = await openTaf(local('twoContig.taf.gz'))
    expect(file.getRefNames()).toEqual(['ctgA', 'ctgB'])
    const query = { refName: 'ctgA', start: 0, end: 4 }
    const slice = await file.readSlice(query)
    expect(slice!.text).not.toMatch(/ctgB/)
    const { blocks } = await blocksOf(file, 'ctgA', 0, 4)
    expect(blocks.map(b => [b.start, b.end])).toEqual([[0, 4]])
  })

  test('takes the base encoding from the header', async () => {
    const taf = (header: string, columns: string[]) => {
      const text = `${header}\n${columns[0]} ; i 0 hg38.chr1 100 + 1000 i 1 mm10.chr2 50 + 900\n${columns[1]}\n`
      return openTaf({
        filehandle: memory(
          Buffer.concat([bgzfBlock(Buffer.from(text)), BGZF_EOF]),
        ),
        taiFilehandle: memory(
          new TextEncoder().encode(`hg38.chr1\t100\t${header.length + 1}\n`),
        ),
      })
    }
    const encoded = await taf('#taf version:1 run_length_encode_bases:1', [
      'A 2',
      'C 1 G 1',
    ])
    const plain = await taf('#taf version:1', ['AA', 'CG'])
    const { blocks } = await blocksOf(encoded, 'chr1', 100, 102)
    expect(blocks[0]!.alignments.mm10!.seq).toBe('AG')
    expect(blocks[0]!.alignments).toEqual(
      (await blocksOf(plain, 'chr1', 100, 102)).blocks[0]!.alignments,
    )
  })

  test('rejects where the header cannot be read', async () => {
    await expect(
      openTaf({
        ...local('twoContig.taf.gz'),
        filehandle: new LocalFile('/nonexistent/missing.taf.gz'),
      }),
    ).rejects.toThrow()
  })
})

describe('getBlocks', () => {
  test.each([
    ['MAF', openMaf, 'stanzas.maf.gz', 'chr1'],
    ['TAF', openTaf, 'evolverMammals.taf.gz', 'Anc0refChr0'],
  ])('returns what readBlocks passes to a sink: %s', async (...args) => {
    const [, open, name, refName] = args
    const file = await open(local(name))
    const blocks = await file.getBlocks({ refName, start: 0, end: 5000 })
    const { blocks: expected } = await blocksOf(file, refName, 0, 5000)
    expect(blocks.length).toBeGreaterThan(0)
    expect(
      blocks.map(({ id, refSeq, rows, empties, ...rest }) => ({
        ...rest,
        uniqueId: id,
        refSrc: '',
        seq: refSeq,
        alignments: Object.fromEntries(
          rows.map(({ sampleId, ...row }) => [sampleId, row]),
        ),
        empties: Object.fromEntries(
          empties.map(({ sampleId, ...empty }) => [sampleId, empty]),
        ),
      })),
    ).toEqual(expected)
  })

  test('is empty for a chromosome the index lacks', async () => {
    const file = await openMaf(local('stanzas.maf.gz'))
    expect(
      await file.getBlocks({ refName: 'nope', start: 0, end: 5000 }),
    ).toEqual([])
  })

  test('rejects when aborted', async () => {
    const file = await openMaf(local('stanzas.maf.gz'))
    await expect(
      file.getBlocks(
        { refName: 'chr1', start: 0, end: 5000 },
        { signal: AbortSignal.abort() },
      ),
    ).rejects.toThrow()
  })
})

test('an aborted read parses nothing', async () => {
  const file = await openMaf(local('stanzas.maf.gz'))
  const sink = new ObjectSink()
  await expect(
    file.readBlocks({ refName: 'chr1', start: 0, end: 5000 }, sink, {
      signal: AbortSignal.abort(),
    }),
  ).rejects.toThrow()
  expect(sink.blocks).toEqual([])
})

test('revcom complements ambiguity codes and keeps case and gaps', () => {
  expect(revcom('ACGTRYMKSWHBVDNX-acgtrymkswhbvdnx')).toBe(
    'xnhbvdwsmkryacgt-XNHBVDWSMKRYACGT',
  )
  const long = 'AAC-gt'.repeat(100)
  expect(revcom(long)).toBe('ac-GTT'.repeat(100))
})
