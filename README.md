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

const url = 'https://example.com/alignment.taf.gz'
const file = await openTaf({
  filehandle: new RemoteFileWithRangeCache(url),
  taiFilehandle: new RemoteFileWithRangeCache(`${url}.tai`),
})

const blocks = await file.getBlocks({ refName: 'chr1', start: 1000, end: 2000 })

for (const { start, end, rows } of blocks) {
  console.log(`block at ${start}-${end}`)
  for (const { sampleId, srcRefName, srcStart, strand, seq } of rows) {
    console.log(sampleId, srcRefName, srcStart, strand, seq)
  }
}
```

Blocks that overlap the region are returned whole, so the first and last can
extend past it.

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

For large alignments, `readBlocks` passes each row to a callback instead of
building an object for it. See [docs/api.md](docs/api.md#mafblocksink) for its
arguments, the rest of the API and how genome names are split.

## Academic use

Written with [NHGRI](http://genome.gov) funding as part of
[JBrowse](http://jbrowse.org). If you use this in a publication, please cite the
most recent JBrowse paper at [jbrowse.org](http://jbrowse.org).

## License

MIT
