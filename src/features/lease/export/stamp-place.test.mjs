/**
 * Город на печати по адресу и коду региона ИНН.
 * Запуск: node --experimental-strip-types src/features/lease/export/stamp-place.test.mjs
 */
import assert from 'node:assert/strict'
import { stampPlace } from './stamp-place.ts'

assert.equal(stampPlace('7707083893', ''), 'Г. МОСКВА')
assert.equal(stampPlace('9712345678', ''), 'Г. МОСКВА')
assert.equal(stampPlace('7812345678', ''), 'Г. САНКТ-ПЕТЕРБУРГ')
assert.equal(stampPlace('1655123456', ''), 'РЕСП. ТАТАРСТАН')
assert.equal(stampPlace('5001123456', ''), 'МОСКОВСКАЯ ОБЛ.')
assert.equal(stampPlace('9901123456', ''), '')
assert.equal(stampPlace('7707083893', '420000, г. Казань, ул. Баумана, д. 1'), 'Г. КАЗАНЬ')
assert.equal(stampPlace('', 'Санкт-Петербург, Невский пр., д. 1'), 'Г. САНКТ-ПЕТЕРБУРГ')
assert.equal(stampPlace('', 'Москва, Пресненская наб., д. 2'), 'Г. МОСКВА')
assert.equal(stampPlace('123', ''), '')

console.log('stamp-place tests: ok')