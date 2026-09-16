import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { tournamentsApi } from '../api/tournaments'
import type { Tournament, TournamentStatus } from '../api/types'
import { findEventWithSiblings } from '../lib/tournamentEvents'
import { formatDateRange } from '../lib/formatDate'
import StatusBadge from './StatusBadge'
import s from './TournamentHeader.module.css'

// Экраны зала, кроме главного табло. Список тот же, что был в
// TournamentDetailPage: на самом табло они переключаются клавишами 1–5 и
// стрелками, но открыть сразу нужный тоже надо уметь.
const DISPLAY_BOARDS = [
  { path: '/info', label: 'Заставка', title: 'Название турнира и номинация — для перерывов' },
  { path: '/list', label: 'Участники', title: 'Список участников на весь экран' },
  { path: '/groups', label: 'Группы', title: 'Составы групп и положение в них' },
  { path: '/bracket', label: 'Сетка', title: 'Сетка плейофф на весь экран' },
]

export interface StatusTransition {
  status: TournamentStatus
  label: string
  confirm?: string
}

interface Props {
  tournament: Tournament
  /** Переходы статуса. Пусто — шапка без кнопок: так она стоит на списке
   *  встреч, где решение «начать бои» принимать неоткуда и незачем. */
  transitions?: StatusTransition[]
  onTransition?: (status: TournamentStatus) => void
  transitionPending?: boolean
}

export default function TournamentHeader({
  tournament,
  transitions = [],
  onTransition,
  transitionPending = false,
}: Props) {
  // Соседние номинации ищутся по общему списку турниров. Запрос тот же, что у
  // главного экрана, и TanStack отдаёт его из кэша — отдельного эндпоинта под
  // это не заводится (его и нет: связь номинаций восстанавливается на фронте,
  // см. `lib/tournamentEvents.ts`).
  const { data: allTournaments } = useQuery({
    queryKey: ['tournaments'],
    queryFn: tournamentsApi.list,
  })
  const event = findEventWithSiblings(allTournaments ?? [], tournament.id)

  const dates = formatDateRange(tournament.startDate, tournament.endDate)
  const participantsWord = tournament.participantKind === 'Team' ? 'команд' : 'участников'

  return (
    <header className={s.header}>
      <div className={s.titleRow}>
        <div>
          <h1 className={s.title}>{tournament.name}</h1>
          <div className={s.meta}>
            {dates && <span>{dates}</span>}
            {tournament.location && <span>{tournament.location}</span>}
            <span>
              {tournament.participants.length} {participantsWord}
            </span>
            {/* Номинация одиночного турнира — чипом здесь же. У мероприятия из
                нескольких она уходит в переключатель ниже, чтобы не дублировать. */}
            {tournament.nomination && !event && <span className="chip">{tournament.nomination}</span>}
          </div>
        </div>
        <StatusBadge status={tournament.status} />
      </div>

      {tournament.description && <p className={s.description}>{tournament.description}</p>}

      {event && (
        <nav className={s.nominations}>
          <span className={s.nominationsLabel}>Номинации</span>
          {event.nominations.map(sibling => {
            const current = sibling.id === tournament.id
            return current ? (
              // Текущая номинация — не ссылка: клик по ней никуда не ведёт, и
              // курсор об этом должен сказать заранее.
              <span key={sibling.id} className={`${s.tab} ${s.tabActive}`} aria-current="page">
                {sibling.nomination}
                <StatusBadge status={sibling.status} short />
              </span>
            ) : (
              <Link key={sibling.id} to={`/tournaments/${sibling.id}`} className={s.tab}>
                {sibling.nomination}
                <StatusBadge status={sibling.status} short />
              </Link>
            )
          })}
        </nav>
      )}

      <div className={s.actions}>
        <div className={s.transitions}>
          {transitions.map(t => (
            <button
              key={t.status}
              onClick={() => {
                if (t.confirm && !window.confirm(t.confirm)) return
                onTransition?.(t.status)
              }}
              disabled={transitionPending}
              // Первый переход в списке — основной путь турнира («Начать бои»,
              // «Завершить»); остальные откатывают или отменяют.
              className={t.status === transitions[0].status ? 'btn-primary' : undefined}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className={s.boards}>
          {/* Табло для зала (АР-14): вкладка того же браузера на второй монитор.
              Показывает бой, выведенный кнопкой с карточки боя, иначе начатый
              последним. Для нескольких площадок есть табло ристалища (АР-17) —
              ссылки на них в секции ристалищ ниже. */}
          <a
            href={`/display/tournament/${tournament.id}`}
            target="_blank"
            rel="noopener"
            title="Табло зала: показывает бой, выведенный кнопкой «Вывести на табло зала» с карточки боя, иначе начатый последним. Если бои идут на нескольких площадках, заведите ристалища и откройте табло каждого — оно переключается само."
            className={`${s.board} ${s.boardMain}`}
          >
            🖵 Табло для зала
          </a>
          {DISPLAY_BOARDS.map(b => (
            <a
              key={b.path}
              href={`/display/tournament/${tournament.id}${b.path}`}
              target="_blank"
              rel="noopener"
              title={b.title}
              className={s.board}
            >
              {b.label}
            </a>
          ))}
        </div>
      </div>
    </header>
  )
}
