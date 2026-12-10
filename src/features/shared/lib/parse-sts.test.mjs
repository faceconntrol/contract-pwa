/**
 * Разбор текста СТС без OCR.
 * Запуск: node --experimental-strip-types src/features/shared/lib/parse-sts.test.mjs
 */
import assert from 'node:assert/strict'
import { parseStsText } from './parse-sts.ts'

const labeled = parseStsText(`
СВИДЕТЕЛЬСТВО О РЕГИСТРАЦИИ ТС
Регистрационный знак
А123ВС777
Идентификационный номер (VIN)
XTA211440C5123456
Марка
MERCEDES-BENZ
Модель
E 200
Год выпуска
2019
Цвет
ЧЕРНЫЙ
бензин
Паспорт ТС
77 УС 123456
Собственник
ИВАНОВА АННА ПЕТРОВНА
г. Москва, ул. Лесная, д. 5
99 24 654321
Количество мест 4
`)

assert.equal(labeled.plate, 'А123ВС 777')
assert.equal(labeled.vin, 'XTA211440C5123456')
assert.equal(labeled.makeModel, 'Mercedes-Benz E-class')
assert.equal(labeled.year, '2019')
assert.equal(labeled.color, 'Черный')
assert.equal(labeled.engineType, 'бензин')
assert.equal(labeled.pts, '77 УС 123456')
assert.equal(labeled.sts, '99 24 654321')
assert.equal(labeled.ownerName, 'Иванова Анна Петровна')
assert.match(labeled.ownerAddress, /Москва/)
assert.equal(labeled.seats, '4')

const latin = parseStsText('A123BC77\nWBAJB0C50JB123456\nМарка\nBMW\nМодель\n530')
assert.equal(latin.plate, 'А123ВС 77')
assert.equal(latin.vin, 'WBAJB0C50JB123456')
assert.equal(latin.makeModel, 'BMW 5-series')
assert.equal(parseStsText('дизельный').engineType, 'дизель')
assert.equal(parseStsText('гибридный бензиновый').engineType, 'гибрид')

console.log('parse-sts tests: ok')
