// Форматирование дат турнира. Один модуль на пульт и на табло: даты одного и
// того же турнира на экране в зале и в списке организатора обязаны совпадать
// вплоть до того, повторяется ли месяц дважды.

export interface DateRangeOptions {
  /** `long` — «12–13 апреля 2026», `short` — «12–13 апр 2026». */
  month?: 'long' | 'short'
}

/**
 * Диапазон дат турнира. Однодневный турнир — одна дата, а не «12 — 12 апреля».
 * Пустая строка на неразобранной дате: подпись без даты лучше, чем «Invalid Date»
 * на табло в зале.
 */
export function formatDateRange(
  startIso: string,
  endIso: string,
  { month = 'long' }: DateRangeOptions = {},
): string {
  const start = new Date(startIso)
  const end = new Date(endIso)
  if (Number.isNaN(start.valueOf())) return ''

  const full = (d: Date) =>
    d.toLocaleDateString('ru', { day: 'numeric', month, year: 'numeric' })

  if (Number.isNaN(end.valueOf()) || start.toDateString() === end.toDateString()) {
    return full(start)
  }

  // Один месяц — не повторяем его дважды: «12–13 апреля 2026».
  const sameMonth =
    start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
  return sameMonth ? `${start.getDate()}–${full(end)}` : `${full(start)} — ${full(end)}`
}
