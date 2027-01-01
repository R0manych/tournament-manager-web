// Поиск по людям: регистр, «ё», дефисы и лишние пробелы не должны мешать найти
// «Иванова-Петрова Алёна» по «петрова ален». Та же нормализация, что у
// сопоставления Hemagon на бэкенде (`HemagonNames.Normalize`), — иначе поиск и
// подсказки «похож на» расходились бы на одних и тех же именах.
export function normalizeForSearch(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Совпадает ли запрос с полями записи. Каждое слово запроса должно найтись хотя
 * бы в одном поле: «сокол иван» находит Ивана из «Сокола», порядок слов не важен.
 */
export function matchesSearch(query: string, ...fields: (string | undefined | null)[]): boolean {
  const words = normalizeForSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return true
  const haystack = fields.map(normalizeForSearch).join(' ')
  return words.every(w => haystack.includes(w))
}
