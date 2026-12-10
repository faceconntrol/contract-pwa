import type { EngineTypePreset } from '../constants/engine-types'

/** Поля свидетельства о регистрации ТС, которые удаётся прочитать с бланка. */
export interface StsFields {
  plate: string
  vin: string
  makeModel: string
  year: string
  color: string
  engineType: string
  sts: string
  pts: string
  ownerName: string
  ownerAddress: string
  seats: string
}

const FIELD_KEYS: Array<keyof StsFields> = [
  'plate',
  'vin',
  'makeModel',
  'year',
  'color',
  'engineType',
  'sts',
  'pts',
  'ownerName',
  'ownerAddress',
  'seats',
]

const LATIN_TO_CYR: Record<string, string> = {
  A: 'А',
  B: 'В',
  E: 'Е',
  K: 'К',
  M: 'М',
  H: 'Н',
  O: 'О',
  P: 'Р',
  C: 'С',
  T: 'Т',
  Y: 'У',
  X: 'Х',
}

const PLATE_LETTERS = 'АВЕКМНОРСТУХ'
const COLORS = [
  'серебристый',
  'золотистый',
  'коричневый',
  'бежевый',
  'фиолетовый',
  'оранжевый',
  'голубой',
  'зелёный',
  'зеленый',
  'красный',
  'чёрный',
  'черный',
  'белый',
  'синий',
  'серый',
  'жёлтый',
  'желтый',
]

const LABEL =
  /регистрационн|идентификационн|\bvin\b|марка|модель|категор|тип тс|год выпуска|шасси|кузов|цвет|мощност|экологическ|паспорт|масса|собственник|особые отметки|код подразделения|дата выдачи|адрес/i

export function emptyStsFields(): StsFields {
  return {
    plate: '',
    vin: '',
    makeModel: '',
    year: '',
    color: '',
    engineType: '',
    sts: '',
    pts: '',
    ownerName: '',
    ownerAddress: '',
    seats: '',
  }
}

export function hasStsData(fields: StsFields): boolean {
  return FIELD_KEYS.some((key) => fields[key].length > 0)
}

export function mergeStsFields(parts: StsFields[]): StsFields {
  const merged = emptyStsFields()
  for (const part of parts) {
    for (const key of FIELD_KEYS) {
      if (!merged[key] && part[key]) merged[key] = part[key]
    }
  }
  return merged
}

/** Разбирает текст, полученный с лицевой и оборотной сторон СТС. */
export function parseStsText(raw: string): StsFields {
  const fields = emptyStsFields()
  const text = raw.replace(/\u00a0/g, ' ')
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  fields.plate = findPlate(text)
  fields.vin = findVin(text)
  fields.year = valueAfter(lines, /год\s+выпуска/i).match(/(?:19|20)\d{2}/)?.[0] ?? findYear(text)
  fields.color = normalizeColor(valueAfter(lines, /^цвет(?:\s|$)/i) || findColor(text))
  fields.engineType = findEngineType(text)
  fields.seats = findSeats(text)

  const { make, model } = readMakeAndModel(lines)
  fields.makeModel = mapMakeModel(make, model)

  const documents = readDocumentNumbers(text)
  fields.pts = documents.pts
  fields.sts = documents.sts

  const owner = extractOwner(lines)
  fields.ownerName = owner.name
  fields.ownerAddress = owner.address

  return fields
}

function findPlate(text: string): string {
  // В буквенных местах OCR читает «О» как ноль и «В» как восьмёрку: М3720Е178, C9848C199.
  const match = text
    .toUpperCase()
    .match(/[A-ZА-Я08]\s*\d{3}\s*[A-ZА-Я08]{2}\s*\d{2,3}/)
  if (!match) return ''
  return normalizePlateToken(match[0])
}

function normalizePlateToken(raw: string): string {
  const compact = [...raw.toUpperCase().replace(/[^0-9A-ZА-Я]/g, '')].map(
    (char) => LATIN_TO_CYR[char] ?? char,
  )
  if (compact.length !== 8 && compact.length !== 9) return ''
  const letter = plateLetter
  const first = letter(compact[0] ?? '')
  const digits = compact.slice(1, 4).join('')
  const pair = `${letter(compact[4] ?? '')}${letter(compact[5] ?? '')}`
  const region = compact.slice(6).join('')
  if (!PLATE_LETTERS.includes(first) || !/^\d{3}$/.test(digits)) return ''
  if (![...pair].every((char) => PLATE_LETTERS.includes(char))) return ''
  if (!/^\d{2,3}$/.test(region)) return ''
  return `${first}${digits}${pair} ${region}`
}

const VIN_LOOKALIKE: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  У: 'Y',
  Х: 'X',
}

function plateLetter(char: string): string {
  if (char === '0') return 'О'
  if (char === '8') return 'В'
  return char
}

function findVin(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    // Номер кузова часто совпадает с VIN, а «шасси №» на пустом бланке склеивается в чужой код.
    if (isChassisLine(line) || isChassisLine(lines[index - 1] ?? '')) continue
    const vin = vinToken(line)
    if (vin) return vin
  }
  return ''
}

function isChassisLine(line: string): boolean {
  return /шасси|кузов|рама/i.test(line)
}

/** Берём VIN только если строка сама им является. Окно из нескольких строк склеивает марку. */
function vinToken(line: string): string {
  let compact = ''
  for (const char of line.toUpperCase()) {
    const mapped = VIN_LOOKALIKE[char] ?? char
    if (/[A-Z0-9]/.test(mapped)) compact += mapped
  }
  compact = fixVin(compact).replace(/^VIN/, '')
  if (compact.length !== 17 || !isVin(compact)) return ''
  return compact
}

function fixVin(value: string): string {
  return value.replaceAll('I', '1').replaceAll('O', '0').replaceAll('Q', '0')
}

function isVin(value: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(value) && /[A-Z]/.test(value)
}

function findYear(text: string): string {
  // OCR иногда приклеивает ноль: «02021».
  const match = text.match(/(?:^|\D)0?((?:19|20)\d{2})(?!\d)/)
  return match?.[1] ?? ''
}

function findColor(text: string): string {
  const lower = text.toLocaleLowerCase('ru')
  return COLORS.find((color) => lower.includes(color)) ?? ''
}

function normalizeColor(value: string): string {
  const lower = value.toLocaleLowerCase('ru').replace(/[^а-яё\s-]/gi, '').trim()
  const known = COLORS.find((color) => lower.includes(color))
  return known ? titleCase(known) : ''
}

function findEngineType(text: string): string {
  const lower = text.toLocaleLowerCase('ru')
  if (lower.includes('гибрид')) return enginePreset('ГИБРИД')
  if (lower.includes('дизел')) return enginePreset('ДИЗЕЛЬ')
  if (lower.includes('бензин')) return enginePreset('БЕНЗИН')
  if (lower.includes('электр')) return 'ЭЛЕКТРИЧЕСКИЙ'
  return ''
}

function enginePreset(value: EngineTypePreset): EngineTypePreset {
  return value
}

function findSeats(text: string): string {
  const match =
    text.match(/мест[аоа]?\D{0,20}(\d{1,2})/i) ?? text.match(/(\d{1,2})\s*мест/i)
  const seats = Number(match?.[1] ?? '')
  if (!Number.isInteger(seats) || seats < 1 || seats > 60) return ''
  return String(seats)
}

function readMakeAndModel(lines: string[]): { make: string; model: string } {
  const model = usefulToken(cleanToken(valueAfter(lines, /^модель(?:\s|$)/i)))
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? '').replace(/^[^0-9a-zа-яё]+/i, '')
    if (!/^марка(?:\s|,|$)/i.test(line)) continue
    let rest = line.replace(/^марка\s*(?:,\s*модель)?/i, '').replace(/^[\s:.\-–]+/, '').trim()
    if (!rest || isLabelLine(rest)) {
      const next = lines[index + 1] ?? ''
      rest = next && !isLabelLine(next) ? next : ''
    }
    const make = usefulToken(cleanToken(rest))
    if (model && model !== make) return { make, model }
    return { make, model: '' }
  }
  return { make: '', model }
}

/** Старый бланк пишет «Марка, модель» в одной строке, подписи вроде «двигателя» — не название. */
function usefulToken(value: string): string {
  if (!value) return ''
  if (/вигател|категор|прицеп|регистрац|идентиф|паспорт|шасси|кузов|выпуск|мощност|масса|экологич|собственник|пункт|пуикт|улиц|област|республик/i.test(value)) {
    return ''
  }
  return value
}

function mapMakeModel(make: string, model: string): string {
  const blob = `${make} ${model}`.toUpperCase()
  if (!asCompact(blob)) return ''
  if (/MAYBACH|МАЙБАХ/.test(blob)) return 'Mercedes-Benz Maybach S-class'
  if (/MERCEDES|МЕРСЕДЕС|BENZ/.test(blob)) {
    if (/\bV[\s-]*CLASS\b|\bV\s?\d{3}\b|VITO|ВИТО/.test(blob)) return 'Mercedes-Benz V-class'
    if (/\bS[\s-]*CLASS\b|\bS\s?\d{3}\b/.test(blob)) return 'Mercedes-Benz S-class'
    if (/\bE[\s-]*CLASS\b|\bE\s?\d{3}\b/.test(blob)) return 'Mercedes-Benz E-class'
  }
  if (/\bBMW\b|БМВ/.test(blob)) {
    if (/\b7\d{2}\b|7[\s-]*(?:SERIES|СЕРИ)/.test(blob)) return 'BMW 7-series'
    if (/\b5\d{2}\b|5[\s-]*(?:SERIES|СЕРИ)/.test(blob)) return 'BMW 5-series'
  }
  return [make, model]
    .map((part) => titleCase(part))
    .filter(Boolean)
    .join(' ')
}

/**
 * Красный номер внизу бланка — это СТС (`99 58 519660`).
 * Серия с буквами — бумажный ПТС. Сплошные 15 цифр электронного ПТС сюда не входят.
 */
function readDocumentNumbers(text: string): { sts: string; pts: string } {
  const stsMatches = [
    ...text.matchAll(/(?<!\d)(\d{2})\s+(\d{2})\s+(?:№\s*)?(\d{6})(?!\d)/gi),
  ]
  const lastSts = stsMatches[stsMatches.length - 1]
  const series = [
    ...text.matchAll(/(?<!\d)(\d{2})\s*([A-ZА-Я]{2})\s*(?:№|N|NO|#)?\s*(\d{6})(?!\d)/gi),
  ][0]
  const letters = [...(series?.[2] ?? '')].map((char) => LATIN_TO_CYR[char] ?? char).join('')
  return {
    sts: lastSts ? `${lastSts[1]} ${lastSts[2]} ${lastSts[3]}` : '',
    pts: series ? `${series[1]} ${letters} ${series[3]}` : '',
  }
}

function extractOwner(lines: string[]): { name: string; address: string } {
  const index = lines.findIndex((line) => /собственник/i.test(line))
  if (index < 0) return { name: '', address: '' }

  const sameLine = lines[index]?.replace(/.*собственник[^:]*:?/i, '').trim() ?? ''
  const chunks = [sameLine, ...lines.slice(index + 1, index + 6)].filter(Boolean)
  const nameParts: string[] = []
  const addressParts: string[] = []
  let addressStarted = false

  for (const chunk of chunks) {
    if (addressStarted && LABEL.test(chunk) && !/адрес/i.test(chunk)) break
    if (isAddress(chunk)) addressStarted = true
    if (!addressStarted && looksLikeName(chunk) && nameParts.length < 1) {
      nameParts.push(titleCase(chunk))
      continue
    }
    if (!addressStarted && nameParts.length > 0 && isLabelLine(chunk)) break
    addressStarted = true
    if (!isLabelLine(chunk)) addressParts.push(chunk)
  }

  return {
    name: nameParts.join(' '),
    address: addressParts.join(', '),
  }
}

function valueAfter(lines: string[], label: RegExp): string {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    if (!label.test(line)) continue
    const sameLine = line.replace(label, '').replace(/^[\s:.\-–]+/, '').trim()
    if (sameLine && !isLabelLine(sameLine)) return sameLine
    const next = lines[index + 1] ?? ''
    if (next && !isLabelLine(next)) return next
  }
  return ''
}

function isLabelLine(line: string): boolean {
  return LABEL.test(line) && line.length < 48
}

function isAddress(line: string): boolean {
  return /адрес|субъект|област|город|(?:^|\s)г\.|ул\.|улиц|просп|переул|дом|(?:^|\s)д\.|квар|(?:^|\s)кв|республик|край/i.test(
    line,
  )
}

function looksLikeName(line: string): boolean {
  const words = line.split(/\s+/).filter(Boolean)
  if (words.length < 2 || words.length > 4) return false
  return words.every((word) => /^[А-ЯЁA-Z][А-ЯЁA-Zа-яёa-z-]{1,}$/.test(word))
}

function cleanToken(value: string): string {
  return value.replace(/[|]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function asCompact(value: string): string {
  return value.replace(/\s+/g, '')
}

function titleCase(value: string): string {
  return value
    .toLocaleLowerCase('ru')
    .split(/(\s+|-)/)
    .map((part) => {
      if (!part.trim() || part === '-') return part
      return part.charAt(0).toLocaleUpperCase('ru') + part.slice(1)
    })
    .join('')
}
