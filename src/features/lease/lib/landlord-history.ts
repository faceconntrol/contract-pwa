import { asTrimmedString } from '@/features/shared/lib/string'
import { secureGetJson, secureSetJson } from '@/features/shared/lib/secure-storage'
import type { LandlordType, LeaseFormState } from '../types'

const STORAGE_KEY = 'contract-pwa:landlord-history'
const MAX_ENTRIES = 30

export interface LandlordHistoryEntry {
  id: string
  label: string
  savedAt: string
  landlordType: LandlordType
  landlordFullName: string
  landlordBirthDate: string
  landlordAddress: string
  companyName: string
  companyInn: string
  companyOgrn: string
  companyKpp: string
  companyAddress: string
  directorPosition: string
  directorName: string
  directorNameNominative: string
  directorBasis: string
}

function withoutCompanyFields(
  entry: Omit<LandlordHistoryEntry, 'id' | 'label' | 'savedAt'>,
): Omit<LandlordHistoryEntry, 'id' | 'label' | 'savedAt'> {
  return {
    ...entry,
    companyName: '',
    companyInn: '',
    companyOgrn: '',
    companyKpp: '',
    companyAddress: '',
    directorPosition: '',
    directorName: '',
    directorNameNominative: '',
    directorBasis: '',
  }
}

function withoutPersonFields(
  entry: Omit<LandlordHistoryEntry, 'id' | 'label' | 'savedAt'>,
): Omit<LandlordHistoryEntry, 'id' | 'label' | 'savedAt'> {
  return {
    ...entry,
    landlordFullName: '',
    landlordBirthDate: '',
    landlordAddress: '',
  }
}

function hasCompanyIdentity(entry: Pick<LandlordHistoryEntry, 'companyName' | 'companyInn'>): boolean {
  return Boolean(asTrimmedString(entry.companyName) || asTrimmedString(entry.companyInn))
}

function hasPersonIdentity(entry: Pick<LandlordHistoryEntry, 'landlordFullName'>): boolean {
  return Boolean(asTrimmedString(entry.landlordFullName))
}

/**
 * Тип для списка «Ранее использованные».
 * Если в записи есть только реквизиты организации, она юрлицо, даже когда тип сохранился как ФЛ.
 * Если есть только ФИО, это физлицо.
 */
export function landlordHistoryKind(entry: LandlordHistoryEntry): LandlordType {
  const company = hasCompanyIdentity(entry)
  const person = hasPersonIdentity(entry)
  if (company && !person) return 'ul'
  if (person && !company) return 'fl'
  if (entry.landlordType === 'ul' || entry.landlordType === 'fl') return entry.landlordType
  return company ? 'ul' : 'fl'
}

function entryLabel(
  entry: Omit<LandlordHistoryEntry, 'id' | 'label' | 'savedAt'>,
  kind: LandlordType,
): string {
  if (kind === 'ul') {
    const name = asTrimmedString(entry.companyName) || 'ЮЛ'
    const inn = asTrimmedString(entry.companyInn)
    return inn ? `${name} · ИНН ${inn}` : name
  }
  return asTrimmedString(entry.landlordFullName) || 'ФЛ'
}

/** Ключ сортировки: для ФЛ — фамилия, для ЮЛ — фамилия руководителя, иначе название. */
export function landlordHistorySortKey(entry: LandlordHistoryEntry): string {
  if (landlordHistoryKind(entry) === 'ul') {
    const director =
      asTrimmedString(entry.directorNameNominative) || asTrimmedString(entry.directorName)
    const surname = director.split(/\s+/)[0]
    if (surname) return surname
    return asTrimmedString(entry.companyName)
  }
  return asTrimmedString(entry.landlordFullName).split(/\s+/)[0] ?? ''
}

function compareBySurname(a: LandlordHistoryEntry, b: LandlordHistoryEntry): number {
  return landlordHistorySortKey(a).localeCompare(landlordHistorySortKey(b), 'ru', {
    sensitivity: 'base',
  })
}

export function splitLandlordHistory(entries: LandlordHistoryEntry[]): {
  fl: LandlordHistoryEntry[]
  ul: LandlordHistoryEntry[]
} {
  return {
    fl: entries.filter((entry) => landlordHistoryKind(entry) === 'fl').sort(compareBySurname),
    ul: entries.filter((entry) => landlordHistoryKind(entry) === 'ul').sort(compareBySurname),
  }
}

function isSameLandlord(a: LandlordHistoryEntry, b: LandlordHistoryEntry): boolean {
  const kind = landlordHistoryKind(a)
  if (kind !== landlordHistoryKind(b)) return false
  if (kind === 'ul') {
    const innA = asTrimmedString(a.companyInn)
    const innB = asTrimmedString(b.companyInn)
    if (innA && innB) return innA === innB
    return asTrimmedString(a.companyName) === asTrimmedString(b.companyName)
  }
  return (
    asTrimmedString(a.landlordFullName).toLowerCase() ===
    asTrimmedString(b.landlordFullName).toLowerCase()
  )
}

function normalizeEntries(parsed: unknown): LandlordHistoryEntry[] {
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter(
      (item): item is LandlordHistoryEntry =>
        Boolean(item && typeof item === 'object' && typeof (item as LandlordHistoryEntry).id === 'string'),
    )
    .map((item) => {
      const entry: LandlordHistoryEntry = {
        id: item.id,
        label: item.label,
        savedAt: item.savedAt,
        landlordType: item.landlordType,
        landlordFullName: item.landlordFullName ?? '',
        landlordBirthDate: item.landlordBirthDate ?? '',
        landlordAddress: item.landlordAddress ?? '',
        companyName: item.companyName ?? '',
        companyInn: item.companyInn ?? '',
        companyOgrn: item.companyOgrn ?? '',
        companyKpp: item.companyKpp ?? '',
        companyAddress: item.companyAddress ?? '',
        directorPosition: item.directorPosition ?? '',
        directorName: item.directorName ?? '',
        directorNameNominative: item.directorNameNominative ?? '',
        directorBasis: item.directorBasis ?? '',
      }
      const kind = landlordHistoryKind(entry)
      return { ...entry, landlordType: kind, label: entryLabel(entry, kind) }
    })
}

export async function loadLandlordHistory(): Promise<LandlordHistoryEntry[]> {
  const parsed = await secureGetJson<unknown>(STORAGE_KEY)
  return normalizeEntries(parsed)
}

async function persist(entries: LandlordHistoryEntry[]): Promise<void> {
  await secureSetJson(STORAGE_KEY, entries.slice(0, MAX_ENTRIES))
}

/** Сохраняет арендодателя из формы (после удачного экспорта). Печать не храним — генерируется заново. */
export async function rememberLandlordFromForm(
  form: LeaseFormState,
): Promise<LandlordHistoryEntry | null> {
  const snapshot: Omit<LandlordHistoryEntry, 'id' | 'label' | 'savedAt'> = {
    landlordType: form.landlordType,
    landlordFullName: asTrimmedString(form.landlordFullName),
    landlordBirthDate: asTrimmedString(form.landlordBirthDate),
    landlordAddress: asTrimmedString(form.landlordAddress),
    companyName: asTrimmedString(form.companyName),
    companyInn: asTrimmedString(form.companyInn),
    companyOgrn: asTrimmedString(form.companyOgrn),
    companyKpp: asTrimmedString(form.companyKpp),
    companyAddress: asTrimmedString(form.companyAddress),
    directorPosition: asTrimmedString(form.directorPosition),
    directorName: asTrimmedString(form.directorName),
    directorNameNominative: asTrimmedString(form.directorNameNominative),
    directorBasis: asTrimmedString(form.directorBasis),
  }

  if (form.landlordType === 'fl' && !snapshot.landlordFullName) return null
  if (form.landlordType === 'ul' && !snapshot.companyName && !snapshot.companyInn) return null

  const kind = form.landlordType
  const stored = kind === 'fl' ? withoutCompanyFields(snapshot) : withoutPersonFields(snapshot)
  const entry: LandlordHistoryEntry = {
    id: crypto.randomUUID(),
    label: entryLabel(stored, kind),
    savedAt: new Date().toISOString(),
    ...stored,
    landlordType: kind,
  }

  const existing = await loadLandlordHistory()
  const withoutDup = existing.filter((item) => !isSameLandlord(item, entry))
  await persist([entry, ...withoutDup])
  return entry
}

export function applyLandlordHistoryToForm(
  form: LeaseFormState,
  entry: LandlordHistoryEntry,
): void {
  form.landlordType = landlordHistoryKind(entry)
  form.landlordFullName = entry.landlordFullName
  form.landlordBirthDate = entry.landlordBirthDate
  form.landlordAddress = entry.landlordAddress
  form.companyName = entry.companyName
  form.companyInn = entry.companyInn
  form.companyOgrn = entry.companyOgrn
  form.companyKpp = entry.companyKpp
  form.companyAddress = entry.companyAddress
  form.directorPosition = entry.directorPosition || 'генерального директора'
  form.directorName = entry.directorName
  form.directorNameNominative = entry.directorNameNominative
  form.directorBasis = entry.directorBasis || 'Устава'
  form.landlordStampDataUrl = ''
}
