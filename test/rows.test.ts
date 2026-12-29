import { expect, test } from 'vitest'

import { copyParent, freeRowId, toMafStatus } from '../src/index.ts'

test('toMafStatus accepts known chars, rejects others', () => {
  expect(toMafStatus('C')).toBe('C')
  expect(toMafStatus('n')).toBe('n')
  expect(toMafStatus('x')).toBeUndefined()
  expect(toMafStatus('')).toBeUndefined()
  expect(toMafStatus(undefined)).toBeUndefined()
})

test('freeRowId numbers copies from 2 and copyParent inverts it', () => {
  const taken = new Set(['a', 'a~2'])
  expect(freeRowId('b', id => taken.has(id))).toBe('b')
  expect(freeRowId('a', id => taken.has(id))).toBe('a~3')
  expect(copyParent('a~3')).toBe('a')
  expect(copyParent('a')).toBeUndefined()
})
