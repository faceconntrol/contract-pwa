import { htmlDocumentToPdfBlob } from '@/features/shared/lib/html-to-pdf'
import { normalizeStampDataUrl } from '@/features/shared/lib/stamp-image'
import { buildLeaseHtml } from './lease-html'
import type { LeaseDocumentModel } from './lease-model'

export async function buildLeasePdf(model: LeaseDocumentModel): Promise<Blob> {
  const landlordStampDataUrl = await normalizeStampDataUrl(model.landlordStampDataUrl)
  return htmlDocumentToPdfBlob(buildLeaseHtml({ ...model, landlordStampDataUrl }), {
    widthPx: 794,
    orientation: 'portrait',
    marginMm: 12,
  })
}
