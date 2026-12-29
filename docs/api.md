# API

- [The sink](#the-sink)
- [Genome names](#genome-names)
- [Methods](#methods)
- [Parsers](#parsers)

## The sink

`readBlocks` calls the methods of a sink that you pass in, and builds no object
per block or row. An alignment of 470 genomes has 470 rows in every block, which
a caller can pack straight into typed arrays.

For each block, the reader calls `startBlock`, then `addRow` for each row, then
`addEmpty` for each MAF `e` line.

### startBlock

| Argument           | Description                                                              |
| ------------------ | ------------------------------------------------------------------------ |
| `id`               | bgzf virtual offset of the block, the same in every read that returns it |
| `start`, `end`     | reference coordinates, always on the forward strand                      |
| `ref`              | text holding the reference sequence                                      |
| `refFrom`, `refTo` | the reference sequence is `ref.slice(refFrom, refTo)`                    |
| `refSampleId`      | sample id of the reference row, `undefined` if `sampleIds` leaves it out |

The reader reverse complements a block whose reference row is on the `-` strand.

### addRow

| Argument     | Description                                                                |
| ------------ | -------------------------------------------------------------------------- |
| `sampleId`   | genome name; further rows of a genome in a block are `name~2`, `name~3`    |
| `text`       | text holding the row's sequence                                            |
| `from`, `to` | the sequence, gaps included, is `text.slice(from, to)`                     |
| `srcRefName` | sequence name in the source genome                                         |
| `srcStart`   | start as in MAF, counted from the reverse complement when `strand` is `-1` |
| `strand`     | `1` or `-1`                                                                |
| `srcSize`    | length of the source sequence                                              |
| `context`    | the row's MAF `i` line, if it has one                                      |

### addEmpty

| Argument   | Description                                                                          |
| ---------- | ------------------------------------------------------------------------------------ |
| `sampleId` | genome name                                                                          |
| `empty`    | the MAF `e` line: `srcRefName`, `srcStart`, `size`, `strand`, `srcSize` and `status` |

### noteUnmatched

Optional. The reader calls it with a `message` after the blocks when none of the
`sampleIds` was in the region.

## Genome names

A source name holds a genome and a sequence. Without `sampleIds`, the reader
splits it by rule:

| Source name       | Genome       | Rule                                |
| ----------------- | ------------ | ----------------------------------- |
| `hg38.chr1`       | `hg38`       | split at the first `.`              |
| `HG002#1#chr1`    | `HG002#1`    | a PanSN name keeps its haplotype    |
| `Species1.1.chr3` | `Species1.1` | a numeric second field is a version |

To split names exactly, and to read only the genomes you list, pass `sampleIds`:

```typescript
const file = await openTaf({
  filehandle,
  taiFilehandle,
  sampleIds: new Set(['hg38', 'Species1.1']),
})
```

## Methods

| Method                           | Description                                                |
| -------------------------------- | ---------------------------------------------------------- |
| `readBlocks(query, sink, opts)`  | download and parse a region                                |
| `readSlice(query, opts)`         | the download half of `readBlocks`                          |
| `parseSlice(slice, query, sink)` | the parse half of `readBlocks`, synchronous                |
| `getRefNames()`                  | reference sequences in the index                           |
| `estimatedBytes(regions)`        | compressed bytes a read downloads, computed from the index |

- `opts` is `{ signal }`, an `AbortSignal`.
- Use `readSlice` and `parseSlice` to report progress between the two halves.
  `readSlice` resolves to `undefined` if the index lacks the reference sequence.
- A read at the end of the last sequence can download more than `estimatedBytes`
  returns.

## Parsers

The package also exports `readMafBlocks`, `readTafSlice`, `MafStanzaReader`,
`RecordSlots` and the name helpers. JBrowse uses them to read bigMaf and
tabix-indexed MAF. They can change in a minor release.
