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

const latin = parseStsText('A123BC77\nVIN\nWBAJB0C50JB123456\nМарка\nBMW\nМодель\n530')
assert.equal(latin.plate, 'А123ВС 77')
assert.equal(latin.vin, 'WBAJB0C50JB123456')
assert.equal(latin.makeModel, 'BMW 5-series')
assert.equal(parseStsText('дизельный').engineType, 'дизель')
assert.equal(parseStsText('гибридный бензиновый').engineType, 'гибрид')

const oldForm = parseStsText(`
Регистрационный знак М3720Е178
Идентификационный номер (VIN)
XTH31100011023624
Марка, модель ГАЗ 3110
Год выпуска ТС 2001
Цвет СНЕЖНО-БЕЛЫЙ
Паспорт ТС серия 52КА № 902367
78 21 № 549858
Шасси № HLAC0N0TCY1CTEBYE
`)
assert.equal(oldForm.plate, 'М372ОЕ 178')
assert.equal(oldForm.vin, 'XTH31100011023624')
assert.equal(oldForm.makeModel, 'Газ 3110')
assert.equal(oldForm.year, '2001')
assert.equal(oldForm.color, 'Белый')
assert.equal(oldForm.sts, '78 21 549858')
assert.equal(oldForm.pts, '52 КА 902367')

const noise = parseStsText('Шасси №\nHLAC0N0TCY1CTEBYE\nМодель двигателя')
assert.equal(noise.vin, '')
assert.equal(noise.makeModel, '')

console.log('parse-sts tests: ok')
