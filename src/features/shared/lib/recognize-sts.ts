import { createWorker, PSM, type Worker } from 'tesseract.js'
import { mergeStsFields, parseStsText, type StsFields } from './parse-sts'

const MAX_EDGE_PX = 1800
const MAX_PHOTOS = 2

let workerPromise: Promise<Worker> | null = null

/** Распознаёт одно или два фото СТС на устройстве и возвращает поля бланка. */
export async function recognizeStsImages(files: Blob[]): Promise<StsFields> {
  const photos = files.slice(0, MAX_PHOTOS)
  if (photos.length === 0) {
    throw new Error('Выберите фото СТС')
  }

  const worker = await getWorker()
  const parsed = []
  for (const photo of photos) {
    const image = await prepareStsImage(photo)
    const result = await worker.recognize(image)
    parsed.push(parseStsText(result.data.text ?? ''))
  }
  return mergeStsFields(parsed)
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
    // AUTO на бланке с защитным фоном оставляет одну строку. Блок читает госномер и цвет.
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
  })
  return worker
}

async function prepareStsImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE_PX / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('Не удалось подготовить фото')
  }
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  increaseContrast(context, width, height)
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
    const gray = (pixels[index] ?? 0) * 0.3 + (pixels[index + 1] ?? 0) * 0.59 + (pixels[index + 2] ?? 0) * 0.11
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
