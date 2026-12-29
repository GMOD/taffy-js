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

To read only some genomes, pass `sampleIds`, a `Set` of genome names, to
`openTaf` or `openMaf`.

See [docs/api.md](docs/api.md) for the sink's arguments, how genome names are
split, and the other methods.

## License

MIT
