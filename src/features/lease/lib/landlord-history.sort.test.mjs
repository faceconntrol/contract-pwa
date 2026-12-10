/**
 * Сортировка истории арендодателей: группы ФЛ/ЮЛ, внутри по фамилии.
 * Запуск: node src/features/lease/lib/landlord-history.sort.test.mjs
 */
import assert from 'node:assert/strict'

function sortKey(entry) {
  if (entry.landlordType === 'ul') {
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
    fl: entries.filter((entry) => entry.landlordType === 'fl').sort(bySurname),
    ul: entries.filter((entry) => entry.landlordType === 'ul').sort(bySurname),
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

console.log('landlord-history sort tests: ok')
