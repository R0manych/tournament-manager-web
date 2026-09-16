// Склейка турниров одного мероприятия по номинациям.
//
// ПОЧЕМУ ЭТО ЭВРИСТИКА, А НЕ ЗАПРОС К СЕРВЕРУ. Номинация в модели — одно
// необязательное текстовое поле `Tournament.Nomination`, «метка, на логику не
// влияющая» (ТЗ §2). Сущности «мероприятие», объединяющей номинации, в модели
// нет. При этом турнир на три номинации — обычное дело, и на бэкенде он лежит
// тремя независимыми записями с одинаковым названием.
//
// Правильное решение — сущность «мероприятие» или справочник номинаций; это
// правка ТЗ и миграция. До неё связь восстанавливается здесь, и восстанавливать
// её нужно осторожно: ошибка склейки прячет турнир, а спрятанный турнир — это
// бой, который не начали.
//
// ПРАВИЛА (каждое стоит на конкретном разборе данных, а не на догадке):
//
//  1. Кандидаты в одно мероприятие — совпадение названия и места. Без учёта
//     регистра и лишних пробелов.
//
//  2. Даты должны идти встык или пересекаться (зазор до суток). Номинации
//     одного мероприятия сплошь и рядом разнесены по дням — лонгсворд в
//     субботу, сабля в воскресенье, — поэтому требовать точного совпадения дат
//     нельзя. А ежегодный «Кубок Севера» в том же зале при этом не склеится:
//     между выпусками год, а не сутки.
//
//  3. В мероприятие входят только турниры с НЕПУСТОЙ и РАЗЛИЧНОЙ номинацией.
//     Это главная защита. В базе лежат две записи «Кубок Чёрного Храма» с одной
//     и той же номинацией и одними датами (одна Active, вторая Completed) и две
//     записи «B-10 check» вовсе без номинации. Это не номинации одного
//     мероприятия, а разные турниры — склеив их, список показал бы две строки
//     с одинаковой подписью, между которыми не выбрать. Такие записи остаются
//     отдельными карточками.
//
// Итог по цене ошибки: ложная склейка требует совпадения названия, места, дат И
// различных непустых номинаций — то есть ровно того, чем мероприятие и
// является. Ложное разделение (турнир уехал в свою карточку) видно сразу и
// чинится правкой названия или дат.

import type { TournamentSummary } from '../api/types'

/** Допустимый зазор между номинациями одного мероприятия. */
const CLUSTER_GAP_DAYS = 1
const DAY_MS = 24 * 60 * 60 * 1000

export interface TournamentEvent {
  /** Стабильный ключ; годится как React-key. */
  key: string
  name: string
  /** Границы мероприятия: самая ранняя и самая поздняя дата его номинаций. */
  startDate: string
  endDate: string
  location?: string
  /**
   * Турниры-номинации, в порядке заведения. Никогда не пуст. Одна запись —
   * обычный турнир с одной номинацией или без неё.
   */
  nominations: TournamentSummary[]
}

/** Название и место сравниваем без учёта регистра и лишних пробелов. */
function textKey(value: string | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Дата как номер дня. Бэкенд отдаёт то `2026-10-12`, то полный ISO; берём
 * только дату, чтобы час съёмки не сдвигал сутки.
 */
function dayNumber(iso: string): number {
  const parsed = Date.parse(iso.slice(0, 10))
  return Number.isNaN(parsed) ? NaN : Math.round(parsed / DAY_MS)
}

function makeEvent(key: string, items: TournamentSummary[]): TournamentEvent {
  const byCreation = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const starts = items.map(t => t.startDate).sort()
  const ends = items.map(t => t.endDate).sort()
  return {
    key,
    // Название и место — как ввёл человек, а не нормализованные под ключ.
    name: byCreation[0].name,
    location: byCreation[0].location,
    startDate: starts[0],
    endDate: ends[ends.length - 1],
    nominations: byCreation,
  }
}

/** Турнир сам по себе: своя карточка, склейка не сработала или не полагается. */
function soloEvent(t: TournamentSummary): TournamentEvent {
  return makeEvent(`t:${t.id}`, [t])
}

/**
 * Разбивает кандидатов (одно название + место) на цепочки по датам: следующий
 * турнир продолжает цепочку, если начинается не позже чем через сутки после её
 * конца.
 */
function clusterByDates(candidates: TournamentSummary[]): TournamentSummary[][] {
  const sorted = [...candidates].sort((a, b) => a.startDate.localeCompare(b.startDate))
  const clusters: TournamentSummary[][] = []
  let spanEnd = NaN

  for (const t of sorted) {
    const start = dayNumber(t.startDate)
    const end = dayNumber(t.endDate)
    const continues =
      clusters.length > 0 &&
      !Number.isNaN(start) &&
      !Number.isNaN(spanEnd) &&
      start <= spanEnd + CLUSTER_GAP_DAYS

    if (continues) {
      clusters[clusters.length - 1].push(t)
      spanEnd = Math.max(spanEnd, Number.isNaN(end) ? spanEnd : end)
    } else {
      clusters.push([t])
      spanEnd = Number.isNaN(end) ? start : Math.max(start, end)
    }
  }
  return clusters
}

/**
 * Из цепочки оставляет мероприятием только турниры с непустой и неповторяющейся
 * номинацией; всё остальное — отдельные карточки. См. правило 3 в шапке файла.
 */
function splitCluster(cluster: TournamentSummary[]): TournamentEvent[] {
  if (cluster.length === 1) return [soloEvent(cluster[0])]

  const seen = new Map<string, number>()
  for (const t of cluster) {
    const key = textKey(t.nomination)
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }

  const members = cluster.filter(t => {
    const key = textKey(t.nomination)
    return key !== '' && seen.get(key) === 1
  })
  const loners = cluster.filter(t => !members.includes(t))

  // Мероприятие есть только если номинаций в нём хотя бы две. Одна оставшаяся
  // номинация — это просто турнир, и своей карточкой она и станет.
  if (members.length < 2) return cluster.map(soloEvent)

  const first = [...members].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
  const key = `e:${textKey(first.name)}|${textKey(first.location)}|${first.startDate.slice(0, 10)}`
  return [makeEvent(key, members), ...loners.map(soloEvent)]
}

/**
 * Группирует список турниров в мероприятия. Мероприятия — по дате начала,
 * ближайшие сверху; номинации внутри — в порядке заведения, чтобы позиция
 * строки не менялась от смены статуса: организатор запоминает её глазами.
 */
export function groupIntoEvents(tournaments: TournamentSummary[]): TournamentEvent[] {
  const buckets = new Map<string, TournamentSummary[]>()
  for (const t of tournaments) {
    const key = `${textKey(t.name)}|${textKey(t.location)}`
    const bucket = buckets.get(key)
    if (bucket) bucket.push(t)
    else buckets.set(key, [t])
  }

  const events: TournamentEvent[] = []
  for (const bucket of buckets.values()) {
    for (const cluster of clusterByDates(bucket)) {
      events.push(...splitCluster(cluster))
    }
  }

  events.sort((a, b) => b.startDate.localeCompare(a.startDate))
  return events
}

/**
 * Мероприятие, которому принадлежит турнир, — для переключателя номинаций в
 * его карточке. Считается той же функцией, что и список: две реализации одной
 * склейки разошлись бы, и список с карточкой стали бы спорить о том, сколько у
 * мероприятия номинаций.
 *
 * Возвращает `undefined`, если турнир одиночный: переключать нечего, и рисовать
 * переключатель из одной кнопки не надо.
 */
export function findEventWithSiblings(
  tournaments: TournamentSummary[],
  tournamentId: string,
): TournamentEvent | undefined {
  const event = groupIntoEvents(tournaments).find(e =>
    e.nominations.some(t => t.id === tournamentId),
  )
  return event && event.nominations.length > 1 ? event : undefined
}
