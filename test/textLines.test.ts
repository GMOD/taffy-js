import { describe, expect, test } from 'vitest'

import { byteOffsetsOf } from '../src/textLines.ts'

describe('byteOffsetsOf', () => {
  const offsets = (bytes: number[], lineStarts: number[]) => {
    const at = byteOffsetsOf(
      new TextDecoder().decode(Uint8Array.from(bytes)),
      Uint8Array.from(bytes),
    )
    return lineStarts.map(c => at(c))
  }
  const BOM = [0xef, 0xbb, 0xbf]

  test('steps past a BOM, a 2-byte character and an invalid byte', () => {
    const bytes = [...BOM, 0x61, 10, 0xc3, 0xa9, 10, 0xff, 10, 0x62, 10]
    expect(offsets(bytes, [0, 2, 4, 6])).toEqual([3, 5, 8, 10])
  })

  test('offsets ASCII after a BOM by the BOM alone', () => {
    expect(offsets([...BOM, 0x61, 10, 0x62, 10], [0, 2])).toEqual([3, 5])
  })
})
