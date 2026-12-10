/** Длинная сторона файла печати: хватает для оттиска ~42 мм без мыла. */
const MAX_STAMP_EDGE_PX = 900

/** Белая бумага на скане: выше этой яркости и почти без цвета — это фон. */
const PAPER_LUMA_CLEAR = 242
const PAPER_LUMA_START = 206
/** Насыщенный пиксель — краска, его не вырезаем. */
const INK_SATURATION = 36

/**
 * Убирает белый и почти белый фон, чтобы оттиск не закрывал строку подписи прямоугольником.
 * Цветная краска остаётся. Светлую кайму по краю букв приглушает.
 */
export function knockoutPaperBackground(pixels: Uint8ClampedArray): void {
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index] ?? 0
    const green = pixels[index + 1] ?? 0
    const blue = pixels[index + 2] ?? 0
    const alpha = pixels[index + 3] ?? 0
    if (alpha === 0) continue

    const maxChannel = Math.max(red, green, blue)
    const minChannel = Math.min(red, green, blue)
    const saturation = maxChannel - minChannel
    const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue

    if (saturation >= INK_SATURATION) {
      if (luma > 232) {
        const fade = Math.max(0, (PAPER_LUMA_CLEAR + 3 - luma) / 13)
        pixels[index + 3] = Math.round(alpha * fade)
      }
      continue
    }

    if (luma >= PAPER_LUMA_CLEAR) {
      pixels[index + 3] = 0
      continue
    }

    if (luma > PAPER_LUMA_START) {
      const fade = (PAPER_LUMA_CLEAR - luma) / (PAPER_LUMA_CLEAR - PAPER_LUMA_START)
      pixels[index + 3] = Math.round(alpha * fade)
    }
  }
}

/** Сжимает загруженную печать и вырезает белый фон. В документ уходит PNG с прозрачностью. */
export async function fileToStampDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Нужен файл изображения (PNG, JPG, WebP)')
  }

  const bitmap = await createImageBitmap(file)
  try {
    return stampBitmapToPng(bitmap, MAX_STAMP_EDGE_PX)
  } finally {
    bitmap.close()
  }
}

/** То же вырезание фона для печати, которая уже лежит в черновике. */
export async function normalizeStampDataUrl(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return dataUrl

  const response = await fetch(dataUrl)
  const blob = await response.blob()
  const bitmap = await createImageBitmap(blob)
  try {
    return stampBitmapToPng(bitmap, MAX_STAMP_EDGE_PX)
  } finally {
    bitmap.close()
  }
}

function stampBitmapToPng(bitmap: ImageBitmap, maxEdge: number): string {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas недоступен')

  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)

  const image = ctx.getImageData(0, 0, width, height)
  knockoutPaperBackground(image.data)
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

export interface StampBinary {
  bytes: Uint8Array
  type: 'png' | 'jpg'
  width: number
  height: number
}

export async function dataUrlToStampBinary(dataUrl: string): Promise<StampBinary | null> {
  if (!dataUrl.startsWith('data:image/')) return null
  const normalized = await normalizeStampDataUrl(dataUrl)

  const match = /^data:(image\/[a-zA-Z0+.-]+);base64,(.+)$/.exec(normalized)
  if (!match) return null

  const mime = match[1] ?? ''
  const base64 = match[2] ?? ''
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }

  const type: 'png' | 'jpg' = mime.includes('png') ? 'png' : 'jpg'

  const dims = await readImageSize(normalized)
  return {
    bytes,
    type,
    width: dims.width,
    height: dims.height,
  }
}

function readImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => reject(new Error('Не удалось прочитать изображение печати'))
    img.src = dataUrl
  })
}
