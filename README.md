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

interface Row {
  sampleId: string
  refName: string
  start: number
  strand: number
  seq: string
}
const blocks: { start: number; end: number; rows: Row[] }[] = []

const sink: MafBlockSink = {
  startBlock(id, start, end) {
    blocks.push({ start, end, rows: [] })
  },
  addRow(sampleId, text, from, to, refName, start, strand) {
    const seq = text.slice(from, to)
    blocks.at(-1)!.rows.push({ sampleId, refName, start, strand, seq })
  },
  // called for a genome with no sequence in the block (a MAF `e` line)
  addEmpty() {},
}
await file.readBlocks({ refName: 'chr1', start: 1000, end: 2000 }, sink)

for (const { start, end, rows } of blocks) {
  console.log(`block at ${start}-${end}`)
  for (const { sampleId, seq } of rows) {
    console.log(sampleId, seq)
  }
}
```

`readBlocks` resolves to nothing. It passes each block and row to the methods of
the sink, and has made every call by the time its promise resolves. The sink
above collects them into `blocks`. Blocks that overlap the region are returned
whole, so the first and last can extend past it.

`openMaf` takes the same arguments for a `.maf.gz`. Coordinates are 0-based and
half-open.

[`@gmod/range-cache-filehandle`](https://github.com/GMOD/range-cache-filehandle)
merges nearby reads into one HTTP request and reuses bytes across queries. For
local files, pass a `LocalFile` from
[`generic-filehandle2`](https://github.com/GMOD/generic-filehandle2):

```typescript
import { LocalFile } from 'generic-filehandle2'

const local = await openTaf({
  filehandle: new LocalFile('alignment.taf.gz'),
  taiFilehandle: new LocalFile('alignment.taf.gz.tai'),
})
```

To read only some genomes, pass `sampleIds`:

```typescript
const primates = await openTaf({
  filehandle,
  taiFilehandle,
  sampleIds: new Set(['hg38', 'panTro6']),
})
```

See [docs/api.md](docs/api.md) for the full API, including the sink's arguments
and how genome names are split.

## Academic use

Written with [NHGRI](http://genome.gov) funding as part of
[JBrowse](http://jbrowse.org). If you use this in a publication, please cite the
most recent JBrowse paper at [jbrowse.org](http://jbrowse.org).

## License

MIT
