# API

## `openTaf(args)` and `openMaf(args)`

Open a `.taf.gz` or a `.maf.gz`. Each reads the index and resolves to a
`TaiFile`.

| Arg             | Type                | Description                                                                                        |
| --------------- | ------------------- | -------------------------------------------------------------------------------------------------- |
| `filehandle`    | `GenericFilehandle` | The alignment, as a [generic-filehandle2](https://github.com/GMOD/generic-filehandle2) filehandle  |
| `taiFilehandle` | `GenericFilehandle` | The `.tai` index                                                                                   |
| `sampleIds`     | `Set<string>?`      | Genomes to read, or a promise of them. Defaults to every genome; see [Genome names](#genome-names) |
| `signal`        | `AbortSignal?`      | Aborts the reads that open the file                                                                |

## `TaiFile`

A `query` is `{ refName, start, end }`, 0-based and half-open. `opts` is
`{ signal }`, an `AbortSignal`.

- `getBlocks(query, opts)`: the blocks overlapping a region, in file order, as
  an array of [`MafBlock`](#mafblock).
- `readBlocks(query, sink, opts)`: read the blocks overlapping a region into a
  [sink](#mafblocksink), in file order. Resolves to nothing, once the sink has
  every block.
- `getRefNames()`: the reference sequences in the index.
- `estimatedBytes(regions)`: the compressed bytes that reading an array of
  queries downloads, from the index. A read at the end of the last sequence can
  download more.

To report progress between the download and the parse, call the two halves of
`readBlocks` yourself:

- `readSlice(query, opts)`: the download. Resolves to `undefined` if the index
  lacks the reference sequence.
- `parseSlice(slice, query, sink)`: the parse, which is synchronous.

## `MafBlock`

| Field          | Description                                                              |
| -------------- | ------------------------------------------------------------------------ |
| `id`           | bgzf virtual offset of the block, the same in every read that returns it |
| `start`, `end` | reference coordinates, always on the forward strand                      |
| `refSeq`       | the reference sequence, gaps included                                    |
| `refSampleId`  | sample id of the reference row, `undefined` if `sampleIds` leaves it out |
| `rows`         | a `MafRow` for each aligned sequence, the reference's included           |
| `empties`      | the MAF `e` lines: the fields of [`addEmpty`](#addemptysampleid-empty)   |

A `MafRow` has `seq`, the aligned sequence with its gaps, and the `sampleId`,
`srcRefName`, `srcStart`, `strand`, `srcSize` and `context` that
[`addRow`](#addrowsampleid-text-from-to-srcrefname-srcstart-strand-srcsize-context)
describes.

If none of the `sampleIds` is in the region, each block has empty `rows` and
`empties`. To get a message in that case, use `readBlocks` with a sink that has
[`noteUnmatched`](#noteunmatchedmessage).

## `MafBlockSink`

`readBlocks` calls the methods of a sink that you pass in, and builds no object
per block or row. An alignment of 470 genomes has 470 rows in every block, which
a caller can pack straight into typed arrays.

For each block, the reader calls `startBlock`, then `addRow` for each row, then
`addEmpty` for each MAF `e` line.

### `startBlock(id, start, end, ref, refFrom, refTo, refSampleId)`

| Argument           | Description                                                              |
| ------------------ | ------------------------------------------------------------------------ |
| `id`               | bgzf virtual offset of the block, the same in every read that returns it |
| `start`, `end`     | reference coordinates, always on the forward strand                      |
| `ref`              | text holding the reference sequence                                      |
| `refFrom`, `refTo` | the reference sequence is `ref.slice(refFrom, refTo)`                    |
| `refSampleId`      | sample id of the reference row, `undefined` if `sampleIds` leaves it out |

The reader reverse complements a block whose reference row is on the `-` strand.

### `addRow(sampleId, text, from, to, srcRefName, srcStart, strand, srcSize, context)`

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

### `addEmpty(sampleId, empty)`

| Argument   | Description                                                                          |
| ---------- | ------------------------------------------------------------------------------------ |
| `sampleId` | genome name                                                                          |
| `empty`    | the MAF `e` line: `srcRefName`, `srcStart`, `size`, `strand`, `srcSize` and `status` |

### `noteUnmatched(message)`

An optional method, which the reader calls after the blocks when none of the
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

## Parsers

The package also exports `readMafBlocks`, `readTafSlice`, `MafStanzaReader`,
`RecordSlots` and the name helpers. JBrowse uses them to read bigMaf and
tabix-indexed MAF. They can change in a minor release.
