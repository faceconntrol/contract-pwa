import { createWorker, PSM, type Worker } from 'tesseract.js'
import { mergeStsFields, parseStsText, type StsFields } from './parse-sts'

/** Исходник больше этого режем до обрезки, чтобы не сканировать 12 Мп на телефоне. */
const MAX_SOURCE_EDGE_PX = 1600
/** Карточка шире этого на голограмме разваливает распознавание. */
const MAX_CARD_WIDTH_PX = 900
const MAX_PHOTOS = 2
const LATIN_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

let workerPromise: Promise<Worker> | null = null

/** Распознаёт одно или два фото СТС на устройстве и возвращает поля бланка. */
export async function recognizeStsImages(files: Blob[]): Promise<StsFields> {
  const photos = files.slice(0, MAX_PHOTOS)
  if (photos.length === 0) {
    throw new Error('Выберите фото СТС')
  }

  const worker = await getWorker()
  const parsed: StsFields[] = []
  for (const photo of photos) {
    parsed.push(await recognizeOne(worker, photo))
  }
  return mergeStsFields(parsed)
}

async function recognizeOne(worker: Worker, photo: Blob): Promise<StsFields> {
  const card = await prepareStsImage(photo)
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
    tessedit_char_whitelist: '',
  })
  const full = await worker.recognize(card)
  const fields = parseStsText(full.data.text ?? '')
  if (fields.vin) return fields
  return fillFromLatinBand(worker, card, fields)
}

/**
 * Верх карточки отдельно, только латиница.
 * Так VIN не теряется, когда общий проход читает его кириллическими двойниками.
 */
async function fillFromLatinBand(
  worker: Worker,
  card: HTMLCanvasElement,
  fields: StsFields,
): Promise<StsFields> {
  await worker.setParameters({ tessedit_char_whitelist: LATIN_WHITELIST })
  try {
    const latin = await worker.recognize(topOfCard(card))
    const extra = parseStsText(latin.data.text ?? '')
    if (extra.vin) fields.vin = extra.vin
    if (!fields.plate && extra.plate) fields.plate = extra.plate
  } finally {
    await worker.setParameters({ tessedit_char_whitelist: '' })
  }
  return fields
}

async function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createStsWorker().catch((error: unknown) => {
      workerPromise = null
      throw toRecognitionError(error)
    })
  }
  return workerPromise
}

async function createStsWorker(): Promise<Worker> {
  const worker = await createWorker('rus+eng', 1, {
    langPath: `${import.meta.env.BASE_URL}tessdata`,
    gzip: true,
  })
  await worker.setParameters({
    // AUTO на бланке с защитным фоном оставляет одну строку. Блок читает номер и цвет.
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
  })
  return worker
}

async function prepareStsImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file)
  const sourceScale = Math.min(1, MAX_SOURCE_EDGE_PX / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * sourceScale))
  const height = Math.max(1, Math.round(bitmap.height * sourceScale))
  const source = document.createElement('canvas')
  source.width = width
  source.height = height
  const sourceContext = source.getContext('2d', { willReadFrequently: true })
  if (!sourceContext) {
    bitmap.close()
    throw new Error('Не удалось подготовить фото')
  }
  sourceContext.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const bounds = cardBounds(sourceContext.getImageData(0, 0, width, height))
  const cardScale = Math.min(1, MAX_CARD_WIDTH_PX / bounds.width)
  const cardWidth = Math.max(1, Math.round(bounds.width * cardScale))
  const cardHeight = Math.max(1, Math.round(bounds.height * cardScale))
  const card = document.createElement('canvas')
  card.width = cardWidth
  card.height = cardHeight
  const cardContext = card.getContext('2d', { willReadFrequently: true })
  if (!cardContext) throw new Error('Не удалось подготовить фото')
  cardContext.drawImage(
    source,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
    0,
    0,
    cardWidth,
    cardHeight,
  )
  increaseContrast(cardContext, cardWidth, cardHeight)
  return card
}

interface CardBounds {
  x: number
  y: number
  width: number
  height: number
}

/** Светлый прямоугольник бланка. Салон и рука на фото иначе забивают текст. */
function cardBounds(image: ImageData): CardBounds {
  const { width, height, data } = image
  const xStart = Math.floor(width * 0.08)
  const xEnd = Math.ceil(width * 0.92)
  const yStart = Math.floor(height * 0.08)
  const yEnd = Math.ceil(height * 0.92)
  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0
  let bright = 0

  for (let y = yStart; y < yEnd; y += 2) {
    for (let x = xStart; x < xEnd; x += 2) {
      const index = (y * width + x) * 4
      const luminance =
        (data[index] ?? 0) * 0.3 + (data[index + 1] ?? 0) * 0.59 + (data[index + 2] ?? 0) * 0.11
      if (luminance <= 145) continue
      bright += 1
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }

  const boxWidth = maxX - minX
  const boxHeight = maxY - minY
  if (bright < 40 || boxWidth < width * 0.2 || boxHeight < height * 0.2) {
    return { x: 0, y: 0, width, height }
  }

  const pad = 8
  const x = Math.max(0, minX - pad)
  const y = Math.max(0, minY - pad)
  return {
    x,
    y,
    width: Math.min(width - x, boxWidth + pad * 2),
    height: Math.min(height - y, boxHeight + pad * 2),
  }
}

function topOfCard(source: HTMLCanvasElement): HTMLCanvasElement {
  const height = Math.max(1, Math.round(source.height * 0.45))
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return source
  context.drawImage(source, 0, 0, source.width, height, 0, 0, source.width, height)
  return canvas
}

function increaseContrast(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const image = context.getImageData(0, 0, width, height)
  const pixels = image.data
  for (let index = 0; index < pixels.length; index += 4) {
    const gray =
      (pixels[index] ?? 0) * 0.3 + (pixels[index + 1] ?? 0) * 0.59 + (pixels[index + 2] ?? 0) * 0.11
    const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.35 + 128))
    pixels[index] = contrasted
    pixels[index + 1] = contrasted
    pixels[index + 2] = contrasted
  }
  context.putImageData(image, 0, 0)
}

function toRecognitionError(error: unknown): Error {
  const message = error instanceof Error ? error.message : ''
  if (/fetch|network|traineddata|Failed/i.test(message)) {
    return new Error(
      'Не удалось загрузить распознавание. Откройте приложение с интернетом один раз и повторите.',
    )
  }
  return error instanceof Error ? error : new Error('Не удалось распознать СТС')
}
