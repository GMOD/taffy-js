# @gmod/taffy

[![NPM version](https://img.shields.io/npm/v/@gmod/taffy.svg?style=flat-square)](https://npmjs.org/package/@gmod/taffy)
![Build Status](https://img.shields.io/github/actions/workflow/status/GMOD/taffy-js/publish.yml?branch=main)

Read a region of a bgzip-compressed MAF or TAF multiple alignment, using the
`.tai` index that [taffy](https://github.com/ComparativeGenomicsToolkit/taffy)
writes. Works in node and the browser.

## Install

```bash
npm install @gmod/taffy @gmod/range-cache-filehandle
```

## Usage

```typescript
import { openTaf } from '@gmod/taffy'
import { RemoteFileWithRangeCache } from '@gmod/range-cache-filehandle'

import type { MafBlockSink } from '@gmod/taffy'

const url = 'https://example.com/alignment.taf.gz'
const file = await openTaf({
  filehandle: new RemoteFileWithRangeCache(url),
  taiFilehandle: new RemoteFileWithRangeCache(`${url}.tai`),
})

const sink: MafBlockSink = {
  startBlock(id, start, end) {
    console.log(`block at ${start}-${end}`)
  },
  addRow(sampleId, text, from, to, srcRefName, srcStart, strand) {
    console.log(sampleId, srcRefName, srcStart, strand, text.slice(from, to))
  },
  addEmpty(sampleId, { status }) {
    console.log(sampleId, 'has no sequence here', status)
  },
}
await file.readBlocks({ refName: 'chr1', start: 1000, end: 2000 }, sink)
```

`openMaf` takes the same arguments for a `.maf.gz`. Coordinates are 0-based and
half-open.

## The sink

A read calls your sink instead of returning objects. An alignment of 470 genomes
has 470 rows in every block, and a caller packing them into typed arrays does
not need an object for each.

- `startBlock(id, start, end, ref, refFrom, refTo, refSampleId)`: `id` is the
  bgzf virtual offset of the block, so it is the same in every read that returns
  it. The reference sequence is `ref.slice(refFrom, refTo)`.
- `addRow(sampleId, text, from, to, srcRefName, srcStart, strand, srcSize, context)`:
  the row's sequence, gaps included, is `text.slice(from, to)`. `srcStart` is as
  MAF states it, counted from the reverse complement when `strand` is -1.
  `context` is the row's `i` line.
- `addEmpty(sampleId, empty)`: a MAF `e` line.
- `noteUnmatched(message)`, optional: none of the `sampleIds` was in the region.

A block whose reference row is on the `-` strand is turned over, so `start` and
`end` are always on the forward strand. The second and later rows of one genome
in a block are named `sample~2`, `sample~3`.

## Genome names

A source name such as `hg38.chr1` or `HG002#1#chr1` holds a genome and a
sequence. With no `sampleIds` it is split by rule: PanSN names keep their
haplotype (`HG002#1`), and a numeric second field is a version
(`Species1.1.chr3` is `Species1.1`). Pass `sampleIds`, a `Set` of genome names,
to read only those genomes and to split names exactly.

## Other methods

- `file.getRefNames()`: the reference sequences in the index.
- `file.estimatedBytes(regions)`: the compressed bytes a read downloads, without
  downloading them. A read at the end of the last sequence can go further.
- `file.readSlice(query, { signal })` and `file.parseSlice(slice, query, sink)`:
  the download and the synchronous parse of `readBlocks`, for a caller that
  reports progress between them.

The parsers under these (`readMafBlocks`, `readTafSlice`, `MafStanzaReader`,
`RecordSlots` and the name helpers) are exported too. JBrowse uses them to read
bigMaf and tabix-indexed MAF, and they can change in a minor release.

## License

MIT
