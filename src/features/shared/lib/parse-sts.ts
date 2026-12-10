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

  const numbers = findDocumentNumbers(text)
  const ptsIndex = text.search(/паспорт\s+тс/i)
  const pts = pickNearest(numbers, ptsIndex)
  const sts = numbers.find((item) => item.value !== pts)
  fields.pts = pts
  fields.sts = sts?.value ?? ''

  const owner = extractOwner(lines)
  fields.ownerName = owner.name
  fields.ownerAddress = owner.address

  return fields
}

function findPlate(text: string): string {
  // В буквенных местах OCR часто читает «О» как ноль: М3720Е178.
  const match = text
    .toUpperCase()
    .match(/[A-ZА-Я0]\s*\d{3}\s*[A-ZА-Я0]{2}\s*\d{2,3}/)
  if (!match) return ''
  return normalizePlateToken(match[0])
}

function normalizePlateToken(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^0-9A-ZА-Я]/g, '')
  const mapped = [...compact].map((char) => LATIN_TO_CYR[char] ?? char).join('')
  const match = mapped.match(
    new RegExp(`^([${PLATE_LETTERS}0])(\\d{3})([${PLATE_LETTERS}0]{2})(\\d{2,3})$`),
  )
  if (!match) return ''
  const letter = (value: string) => value.replaceAll('0', 'О')
  return `${letter(match[1] ?? '')}${match[2] ?? ''}${letter(match[3] ?? '')} ${match[4] ?? ''}`
}

function findVin(text: string): string {
  const lines = text.split(/\r?\n/)
  const labeledIndex = lines.findIndex((line) => /vin|идентификационн/i.test(line))
  // VIN берём только рядом с подписью. Иначе «ОТСУТСТВУЕТ» и шум склеиваются в чужой номер.
  if (labeledIndex < 0) return ''
  const window = lines.slice(labeledIndex, labeledIndex + 3).join(' ')
  return vinInFragment(window.replace(/\bvin\b/gi, ' '))
}

/** Ищем VIN только в коротком фрагменте, чтобы номер не склеивался с ГРЗ. */
function vinInFragment(fragment: string): string {
  const compact = fragment.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (compact.length < 17 || compact.length > 24) return ''
  for (let index = 0; index + 17 <= compact.length; index += 1) {
    const candidate = fixVin(compact.slice(index, index + 17))
    if (isVin(candidate)) return candidate
  }
  return ''
}

function fixVin(value: string): string {
  return value.replaceAll('I', '1').replaceAll('O', '0').replaceAll('Q', '0')
}

function isVin(value: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(value) && /[A-Z]/.test(value)
}

function findYear(text: string): string {
  const match = text.match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/)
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
  if (lower.includes('гибрид')) return 'гибрид'
  if (lower.includes('дизел')) return 'дизель'
  if (lower.includes('бензин')) return 'бензин'
  if (lower.includes('электр')) return 'электрический'
  return ''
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
    const line = lines[index] ?? ''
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

interface DocumentNumber {
  value: string
  index: number
}

function findDocumentNumbers(text: string): DocumentNumber[] {
  const found: DocumentNumber[] = []
  const digitPattern = /(?<!\d)(\d{2})\s*(\d{2})\s*(?:№|N|NO|#)?\s*(\d{6})(?!\d)/gi
  const seriesPattern = /(?<!\d)(\d{2})\s*([A-ZА-Я]{2})\s*(?:№|N|NO|#)?\s*(\d{6})(?!\d)/gi
  for (const match of text.matchAll(digitPattern)) {
    found.push({
      value: `${match[1]} ${match[2]} ${match[3]}`,
      index: match.index ?? 0,
    })
  }
  for (const match of text.matchAll(seriesPattern)) {
    const letters = [...(match[2] ?? '')]
      .map((char) => LATIN_TO_CYR[char] ?? char)
      .join('')
    found.push({
      value: `${match[1]} ${letters} ${match[3]}`,
      index: match.index ?? 0,
    })
  }
  return found
}

function pickNearest(numbers: DocumentNumber[], anchor: number): string {
  if (anchor < 0 || numbers.length === 0) return ''
  const after = numbers
    .filter((item) => item.index >= anchor)
    .sort((a, b) => a.index - b.index)[0]
  return after?.value ?? ''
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
