/**
 * Сортировка истории арендодателей: группы ФЛ/ЮЛ, внутри по фамилии.
 * Запуск: node src/features/lease/lib/landlord-history.sort.test.mjs
 */
import assert from 'node:assert/strict'

function hasCompany(entry) {
  return Boolean((entry.companyName || '').trim() || (entry.companyInn || '').trim())
}

function hasPerson(entry) {
  return Boolean((entry.landlordFullName || '').trim())
}

function kind(entry) {
  const company = hasCompany(entry)
  const person = hasPerson(entry)
  if (company && !person) return 'ul'
  if (person && !company) return 'fl'
  if (entry.landlordType === 'ul' || entry.landlordType === 'fl') return entry.landlordType
  return company ? 'ul' : 'fl'
}

function sortKey(entry) {
  if (kind(entry) === 'ul') {
    const director = (entry.directorNameNominative || entry.directorName || '').trim()
    const surname = director.split(/\s+/)[0]
    if (surname) return surname
    return (entry.companyName || '').trim()
  }
  return (entry.landlordFullName || '').trim().split(/\s+/)[0] ?? ''
}

function split(entries) {
  const bySurname = (a, b) => sortKey(a).localeCompare(sortKey(b), 'ru', { sensitivity: 'base' })
  return {
    fl: entries.filter((entry) => kind(entry) === 'fl').sort(bySurname),
    ul: entries.filter((entry) => kind(entry) === 'ul').sort(bySurname),
  }
}

const groups = split([
  { landlordType: 'fl', landlordFullName: 'Сидоров Иван Петрович' },
  { landlordType: 'ul', companyName: 'ООО Альфа', directorNameNominative: 'Яковлев Пётр' },
  { landlordType: 'fl', landlordFullName: 'Авдеева Мария Ивановна' },
  { landlordType: 'ul', companyName: 'ООО Бета', directorNameNominative: 'Борисов Иван' },
])

assert.deepEqual(
  groups.fl.map((entry) => entry.landlordFullName),
  ['Авдеева Мария Ивановна', 'Сидоров Иван Петрович'],
)
assert.deepEqual(
  groups.ul.map((entry) => entry.directorNameNominative),
  ['Борисов Иван', 'Яковлев Пётр'],
)

const mistyped = split([
  {
    landlordType: 'fl',
    landlordFullName: '',
    companyName: 'ООО Ромашка',
    companyInn: '7701234567',
  },
  {
    landlordType: 'ul',
    landlordFullName: 'Кузнецова Анна Сергеевна',
    companyName: '',
    companyInn: '',
  },
])

assert.deepEqual(
  mistyped.fl.map((entry) => entry.landlordFullName),
  ['Кузнецова Анна Сергеевна'],
)
assert.deepEqual(
  mistyped.ul.map((entry) => entry.companyName),
  ['ООО Ромашка'],
)
assert.equal(mistyped.fl.some((entry) => entry.companyName), false)
assert.equal(mistyped.ul.some((entry) => entry.landlordFullName), false)

console.log('landlord-history sort tests: ok')
