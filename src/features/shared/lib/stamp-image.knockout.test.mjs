/**
 * Вырезание белого фона печати.
 * Запуск: node --experimental-strip-types src/features/shared/lib/stamp-image.knockout.test.mjs
 */
import assert from 'node:assert/strict'
import { knockoutPaperBackground } from './stamp-image.ts'

function pixel(red, green, blue, alpha = 255) {
  return new Uint8ClampedArray([red, green, blue, alpha])
}

const paper = pixel(255, 255, 255)
knockoutPaperBackground(paper)
assert.equal(paper[3], 0)

const offWhite = pixel(248, 246, 242)
knockoutPaperBackground(offWhite)
assert.equal(offWhite[3], 0)

const ink = pixel(18, 58, 168)
knockoutPaperBackground(ink)
assert.equal(ink[3], 255)
assert.equal(ink[2], 168)

const alreadyClear = pixel(18, 58, 168, 0)
knockoutPaperBackground(alreadyClear)
assert.equal(alreadyClear[3], 0)

const gray = pixel(230, 230, 230)
knockoutPaperBackground(gray)
assert.ok(gray[3] < 120)

console.log('stamp knockout tests: ok')
