import { asTrimmedString } from '@/features/shared/lib/string'
import type { LeaseFormState } from '../types'
import { stampPlace } from './stamp-place'

/** Квадрат исходника: при печати ~42 мм остаётся резким. */
const STAMP_SIZE = 1080

/** Синяя штемпельная краска, ближе к живому оттиску, чем к векторной заливке. */
const INK = {
  r: 18,
  g: 58,
  b: 168,
}

const STAMP_FONT = '"Times New Roman", Times, "Liberation Serif", serif'

/** Граница после аббревиатуры. `\b` в JS не видит кириллицу, поэтому ООО не отрезалось. */
function abbrAtStart(abbr: string): RegExp {
  return new RegExp(`^\\s*${abbr}(?=\\s|$|["«„])`, 'i')
}

/** Расшифровки организационно-правовых форм для текста по кругу. */
const LEGAL_FORM_EXPANSIONS: Array<{ pattern: RegExp; full: string }> = [
  { pattern: abbrAtStart('ООО'), full: 'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ' },
  { pattern: abbrAtStart('ПАО'), full: 'ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО' },
  { pattern: abbrAtStart('НАО'), full: 'НЕПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО' },
  { pattern: abbrAtStart('ЗАО'), full: 'ЗАКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО' },
  { pattern: abbrAtStart('ОАО'), full: 'ОТКРЫТОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО' },
  { pattern: abbrAtStart('АО'), full: 'АКЦИОНЕРНОЕ ОБЩЕСТВО' },
  { pattern: abbrAtStart('ИП'), full: 'ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ' },
  { pattern: abbrAtStart('ГУП'), full: 'ГОСУДАРСТВЕННОЕ УНИТАРНОЕ ПРЕДПРИЯТИЕ' },
  { pattern: abbrAtStart('МУП'), full: 'МУНИЦИПАЛЬНОЕ УНИТАРНОЕ ПРЕДПРИЯТИЕ' },
  { pattern: abbrAtStart('ПК'), full: 'ПРОИЗВОДСТВЕННЫЙ КООПЕРАТИВ' },
  { pattern: abbrAtStart('НКО'), full: 'НЕКОММЕРЧЕСКАЯ ОРГАНИЗАЦИЯ' },
]

export interface LandlordStampInput {
  landlordType: LeaseFormState['landlordType']
  companyName: string
  companyInn: string
  companyOgrn: string
  companyAddress: string
}

/** Круглая печать арендодателя: двойной обод, дуги, центр. Лёгкий наклон как у ручного оттиска. */
export function generateLandlordStampDataUrl(input: LandlordStampInput): string | null {
  const prepared = prepareStampText(input)
  if (!prepared) return null

  const canvas = document.createElement('canvas')
  canvas.width = STAMP_SIZE
  canvas.height = STAMP_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const place = stampPlace(input.companyInn, input.companyAddress)
  const seed = hashSeed(
    `${input.landlordType}|${prepared.arcText}|${prepared.centerName}|${prepared.ogrn}|${prepared.inn}|${place}`,
  )
  const rnd = mulberry32(seed)
  const geometry = stampGeometry()

  ctx.clearRect(0, 0, STAMP_SIZE, STAMP_SIZE)
  ctx.save()
  ctx.translate(geometry.cx, geometry.cy)
  ctx.rotate((rnd() - 0.5) * 0.07)
  ctx.scale(1, 0.992)
  ctx.translate(-geometry.cx, -geometry.cy)

  drawRings(ctx, geometry)
  drawSeparatorStars(ctx, geometry)
  drawArcText(ctx, prepared.arcText, geometry, 'over', 2.55)
  drawArcText(ctx, place, geometry, 'under', 1.35)
  drawCenterBlock(ctx, prepared, geometry)

  ctx.restore()
  applyInkTexture(ctx, rnd)
  return canvas.toDataURL('image/png')
}

interface StampGeometry {
  cx: number
  cy: number
  outerR: number
  outerWidth: number
  twinR: number
  twinWidth: number
  innerR: number
  innerWidth: number
  legendR: number
}

function stampGeometry(): StampGeometry {
  const cx = STAMP_SIZE / 2
  const cy = STAMP_SIZE / 2
  const outerWidth = STAMP_SIZE * 0.026
  const outerR = STAMP_SIZE / 2 - outerWidth / 2 - STAMP_SIZE * 0.028
  const twinWidth = STAMP_SIZE * 0.0065
  const twinR = outerR - outerWidth * 0.78
  const innerWidth = STAMP_SIZE * 0.007
  const innerR = outerR * 0.76
  const legendR = (twinR - twinWidth + innerR + innerWidth) / 2
  return { cx, cy, outerR, outerWidth, twinR, twinWidth, innerR, innerWidth, legendR }
}

export function stampInputFromLeaseForm(form: LeaseFormState): LandlordStampInput {
  return {
    landlordType: form.landlordType,
    companyName: asTrimmedString(form.companyName),
    companyInn: asTrimmedString(form.companyInn),
    companyOgrn: asTrimmedString(form.companyOgrn),
    companyAddress: asTrimmedString(form.companyAddress),
  }
}

function prepareStampText(input: LandlordStampInput): {
  arcText: string
  centerName: string
  ogrn: string
  inn: string
} | null {
  // Печать только для юрлица — у физлица её нет.
  if (input.landlordType !== 'ul') return null
  if (!input.companyName && !input.companyInn) return null
  const parsed = parseCompanyName(input.companyName)
  return {
    arcText: parsed.formFull,
    centerName: (parsed.tradeName || input.companyName || 'ОРГАНИЗАЦИЯ').toUpperCase(),
    ogrn: input.companyOgrn ? `ОГРН ${input.companyOgrn}` : '',
    inn: input.companyInn ? `ИНН ${input.companyInn}` : '',
  }
}

function parseCompanyName(rawName: string): { formFull: string; tradeName: string } {
  const raw = asTrimmedString(rawName)
  if (!raw) {
    return { formFull: 'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ', tradeName: '' }
  }

  for (const item of LEGAL_FORM_EXPANSIONS) {
    if (!item.pattern.test(raw)) continue
    const withoutForm = raw.replace(item.pattern, '').trim()
    const tradeName = stripQuotes(withoutForm)
    return { formFull: item.full, tradeName }
  }

  // Уже полная формулировка в начале
  const fullMatch = raw.match(
    /^(общество с ограниченной ответственностью|акционерное общество|публичное акционерное общество)\s*/i,
  )
  if (fullMatch) {
    return {
      formFull: fullMatch[1]!.toUpperCase(),
      tradeName: stripQuotes(raw.slice(fullMatch[0].length)),
    }
  }

  return {
    formFull: 'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ',
    tradeName: stripQuotes(raw),
  }
}

function stripQuotes(value: string): string {
  return asTrimmedString(value).replace(/^["«„]\s*|\s*["»“]$/g, '')
}

function ink(alpha: number): string {
  return `rgba(${INK.r}, ${INK.g}, ${INK.b}, ${alpha})`
}

function drawRings(ctx: CanvasRenderingContext2D, geometry: StampGeometry): void {
  strokeCircle(ctx, geometry, geometry.outerR, geometry.outerWidth, 0.96)
  strokeCircle(ctx, geometry, geometry.outerR, geometry.outerWidth + 3, 0.16)
  strokeCircle(ctx, geometry, geometry.twinR, geometry.twinWidth, 0.92)
  strokeCircle(ctx, geometry, geometry.innerR, geometry.innerWidth, 0.92)
}

function strokeCircle(
  ctx: CanvasRenderingContext2D,
  geometry: StampGeometry,
  radius: number,
  lineWidth: number,
  alpha: number,
): void {
  ctx.beginPath()
  ctx.arc(geometry.cx, geometry.cy, radius, 0, Math.PI * 2)
  ctx.strokeStyle = ink(alpha)
  ctx.lineWidth = lineWidth
  ctx.stroke()
}

function drawSeparatorStars(ctx: CanvasRenderingContext2D, geometry: StampGeometry): void {
  const size = STAMP_SIZE * 0.02
  for (const angle of [Math.PI, 0]) {
    drawStar(
      ctx,
      geometry.cx + Math.cos(angle) * geometry.legendR,
      geometry.cy + Math.sin(angle) * geometry.legendR,
      size,
      size * 0.42,
    )
  }
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outer: number,
  inner: number,
): void {
  ctx.beginPath()
  for (let point = 0; point < 10; point += 1) {
    const radius = point % 2 === 0 ? outer : inner
    const angle = -Math.PI / 2 + (point * Math.PI) / 5
    const px = x + Math.cos(angle) * radius
    const py = y + Math.sin(angle) * radius
    if (point === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = ink(0.94)
  ctx.fill()
}

/** over — буквы ногами к центру (верхняя дуга). under — город читается прямо. */
function drawArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  geometry: StampGeometry,
  side: 'over' | 'under',
  maxSpan: number,
): void {
  const value = asTrimmedString(text).toUpperCase()
  if (!value) return

  const chars = [...value]
  const fontSize = fitArcFont(ctx, chars, geometry.legendR, maxSpan)
  ctx.save()
  ctx.font = `bold ${fontSize}px ${STAMP_FONT}`
  ctx.fillStyle = ink(0.96)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const widths = chars.map((char) => ctx.measureText(char).width)
  const textWidth = widths.reduce((sum, width) => sum + width, 0)
  const naturalSpan = textWidth / geometry.legendR
  const span = Math.min(maxSpan, Math.max(naturalSpan * 1.04, naturalSpan))
  const gap = chars.length > 1 ? (span * geometry.legendR - textWidth) / chars.length : 0
  const center = side === 'over' ? -Math.PI / 2 : Math.PI / 2
  const direction = side === 'over' ? 1 : -1
  let angle = center - (direction * span) / 2

  chars.forEach((char, index) => {
    const step = ((widths[index] ?? 0) + gap) / geometry.legendR
    const mid = angle + (direction * step) / 2
    ctx.save()
    ctx.translate(
      geometry.cx + Math.cos(mid) * geometry.legendR,
      geometry.cy + Math.sin(mid) * geometry.legendR,
    )
    ctx.rotate(side === 'over' ? mid + Math.PI / 2 : mid - Math.PI / 2)
    ctx.fillText(char, 0, 0)
    ctx.restore()
    angle += direction * step
  })
  ctx.restore()
}

function fitArcFont(
  ctx: CanvasRenderingContext2D,
  chars: string[],
  radius: number,
  maxSpan: number,
): number {
  const maxSize = Math.round(STAMP_SIZE * 0.046)
  const minSize = Math.round(STAMP_SIZE * 0.02)
  let size = maxSize
  while (size > minSize) {
    ctx.font = `bold ${size}px ${STAMP_FONT}`
    const width = chars.reduce((sum, char) => sum + ctx.measureText(char).width, 0)
    if (width <= radius * maxSpan * 0.96) return size
    size -= 1
  }
  return minSize
}

function drawCenterBlock(
  ctx: CanvasRenderingContext2D,
  prepared: { centerName: string; ogrn: string; inn: string },
  geometry: StampGeometry,
): void {
  const maxWidth = geometry.innerR * 1.62
  const title = prepared.centerName ? `«${prepared.centerName}»` : ''
  const nameSize = fitCenterFont(ctx, title, maxWidth)
  const metaSize = Math.round(STAMP_SIZE * 0.03)
  const nameLines = wrapCenterName(ctx, title, maxWidth, nameSize)
  const lineHeight = nameSize * 1.05
  const metaLines = [prepared.inn, prepared.ogrn].filter(Boolean)
  const nameBlock = (nameLines.length - 1) * lineHeight
  const metaBlock = metaLines.length * metaSize * 1.25
  const block = nameBlock + (metaLines.length > 0 ? metaSize * 0.7 + metaBlock : 0)
  let y = geometry.cy - block / 2

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = ink(0.96)
  ctx.font = `bold ${nameSize}px ${STAMP_FONT}`
  for (const line of nameLines) {
    ctx.fillText(line, geometry.cx, y, maxWidth)
    y += lineHeight
  }

  if (metaLines.length > 0) y += metaSize * 0.35
  ctx.font = `${metaSize}px ${STAMP_FONT}`
  for (const line of metaLines) {
    ctx.fillText(line, geometry.cx, y, maxWidth)
    y += metaSize * 1.25
  }
  ctx.restore()
}

function fitCenterFont(ctx: CanvasRenderingContext2D, name: string, maxWidth: number): number {
  const maxSize = Math.round(STAMP_SIZE * 0.068)
  const minSize = Math.round(STAMP_SIZE * 0.03)
  let size = maxSize
  while (size > minSize) {
    const lines = wrapCenterName(ctx, name, maxWidth, size)
    ctx.font = `bold ${size}px ${STAMP_FONT}`
    const fits = lines.every((line) => ctx.measureText(line).width <= maxWidth)
    if (fits && lines.length <= 3) return size
    size -= 2
  }
  return minSize
}

function wrapCenterName(
  ctx: CanvasRenderingContext2D,
  name: string,
  maxWidth: number,
  fontSize: number,
): string[] {
  ctx.font = `bold ${fontSize}px ${STAMP_FONT}`
  const words = asTrimmedString(name).split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']

  const lines: string[] = []
  let current = words[0] ?? ''
  for (let index = 1; index < words.length; index += 1) {
    const word = words[index] ?? ''
    const trial = `${current} ${word}`
    if (ctx.measureText(trial).width <= maxWidth) current = trial
    else {
      lines.push(current)
      current = word
    }
  }
  lines.push(current)
  return lines.slice(0, 3)
}

function applyInkTexture(ctx: CanvasRenderingContext2D, rnd: () => number): void {
  const { width, height } = ctx.canvas
  const image = ctx.getImageData(0, 0, width, height)
  const data = image.data

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 0
    if (alpha < 8) continue
    const noise = 0.94 + rnd() * 0.06
    const hole = rnd() < 0.001 ? 0.62 : 1
    const drift = (rnd() - 0.5) * 5
    data[index] = clampChannel(INK.r + drift)
    data[index + 1] = clampChannel(INK.g + drift * 0.4)
    data[index + 2] = clampChannel(INK.b + drift * 0.2)
    data[index + 3] = Math.max(0, Math.min(255, alpha * noise * hole))
  }

  ctx.putImageData(image, 0, 0)
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function hashSeed(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}
