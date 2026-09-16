import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { tournamentsApi } from '../api/tournaments'
import type { TournamentSummary } from '../api/types'
import { groupIntoEvents, type TournamentEvent } from '../lib/tournamentEvents'
import { formatDateRange } from '../lib/formatDate'
import { isDemoMode } from '../lib/demoMode'
import StatusBadge from '../components/StatusBadge'
import s from './TournamentsPage.module.css'

function participantsLabel(t: TournamentSummary): string {
  const word = t.participantKind === 'Team' ? 'команд' : 'участников'
  return `${t.participantsCount} ${word}`
}

/** Строка номинации внутри мероприятия. */
function NominationRow({ tournament }: { tournament: TournamentSummary }) {
  return (
    <Link to={`/tournaments/${tournament.id}`} className={s.nomination}>
      <span
        className={tournament.nomination ? s.nominationName : s.nominationNameEmpty}
      >
        {tournament.nomination ?? 'Без номинации'}
      </span>
      <span className={s.count}>{participantsLabel(tournament)}</span>
      <span className={s.statusCell}>
        <StatusBadge status={tournament.status} short />
      </span>
    </Link>
  )
}

/**
 * Мероприятие. Одна номинация — карточка целиком ссылка, отдельная строка под
 * ней ничего не добавила бы. Несколько — заголовок остаётся неинтерактивным:
 * «мероприятия» как адреса не существует, кликать можно только в номинацию.
 */
function EventCard({ event }: { event: TournamentEvent }) {
  const dates = formatDateRange(event.startDate, event.endDate, { month: 'short' })
  const single = event.nominations.length === 1 ? event.nominations[0] : null

  return (
    <article className={`card ${s.event}`}>
      <div className={s.eventHead}>
        <div>
          {single ? (
            <Link to={`/tournaments/${single.id}`} className={s.eventTitle}>
              {event.name}
            </Link>
          ) : (
            <h2 className={s.eventTitle}>{event.name}</h2>
          )}
          <div className={s.eventMeta}>
            {dates && <span>{dates}</span>}
            {event.location && <span>{event.location}</span>}
            {single ? (
              <span>{participantsLabel(single)}</span>
            ) : (
              <span>{event.nominations.length} номинации</span>
            )}
          </div>
        </div>
        {single && <StatusBadge status={single.status} short />}
      </div>

      {!single && (
        <div className={s.nominations}>
          {event.nominations.map(t => (
            <NominationRow key={t.id} tournament={t} />
          ))}
        </div>
      )}
    </article>
  )
}

export default function TournamentsPage() {
  const { data: tournaments, isLoading, error } = useQuery({
    queryKey: ['tournaments'],
    queryFn: tournamentsApi.list,
  })

  // Группировка — чистая функция от ответа, пересчитывать её на каждый рендер
  // незачем.
  const events = useMemo(() => groupIntoEvents(tournaments ?? []), [tournaments])

  return (
    <div>
      <div className={s.head}>
        <h1>Турниры</h1>
        {/* Демо-режим — витрина только для просмотра: создание турниров
            отключено, но кнопка остаётся на месте, а не пропадает молча. */}
        {isDemoMode ? (
          <button
            type="button"
            className="btn-primary btn-lg"
            disabled
            title="Демо-режим: создание турниров отключено"
          >
            + Создать
          </button>
        ) : (
          <Link to="/admin/tournaments/new" className="btn-primary btn-lg">
            + Создать
          </Link>
        )}
      </div>

      {isLoading && <p className="muted">Загрузка…</p>}
      {error && <p className="error">Не удалось загрузить список турниров</p>}

      {!isLoading && !error && events.length === 0 && (
        <div className="empty">
          Турниров пока нет. Первый создаётся кнопкой «Создать» — дальше в него
          загружается формат и заводятся участники.
        </div>
      )}

      <div className={s.list}>
        {events.map(event => (
          <EventCard key={event.key} event={event} />
        ))}
      </div>
    </div>
  )
}
