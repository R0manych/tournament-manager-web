import { Link } from 'react-router-dom'
import type { ParticipantKind } from '../api/types'
import { tournamentTabPath, type TournamentTab } from '../lib/tournamentTabs'
import { isDemoMode } from '../lib/demoMode'
import s from './TournamentTabs.module.css'

// Полоса разделов турнира. Ключи и адреса — в `lib/tournamentTabs.ts`.
//
// Разделы не сравнивают между собой: состав не нужен, пока смотришь сетку, —
// это разные режимы работы, а не части одного документа. Поэтому вкладки, а не
// раскрывающиеся блоки; активный раздел при этом стоит в адресе.

interface Props {
  tournamentId: string
  active: TournamentTab
  participantKind: ParticipantKind
  /** Счётчики. `undefined` — «ещё не знаем», и тогда цифра не рисуется вовсе. */
  counts: {
    roster?: number
    matches?: number
    pistes?: number
  }
}

export default function TournamentTabs({ tournamentId, active, participantKind, counts }: Props) {
  const items: Array<{ key: TournamentTab; label: string; count?: number; title: string }> = [
    {
      key: 'roster',
      label: participantKind === 'Team' ? 'Команды' : 'Состав',
      count: counts.roster,
      title: participantKind === 'Team'
        ? 'Команды турнира и их составы'
        : 'Заявленные участники, посев, снятие с турнира',
    },
    { key: 'format', label: 'Формат', title: 'Формат турнира: YAML, фазы, заморозка вне черновика' },
    { key: 'bracket', label: 'Сетка', title: 'Группы, таблицы и сетка плейофф; генерация следующего этапа' },
    {
      key: 'matches',
      label: participantKind === 'Team' ? 'Встречи' : 'Бои',
      count: counts.matches,
      title: 'Список всех встреч турнира с назначением на ристалища',
    },
    { key: 'pistes', label: 'Ристалища', count: counts.pistes, title: 'Площадки турнира и табло каждой из них' },
  ]

  // Демо-режим — публичная витрина только для просмотра: состав, формат, бои
  // (ввод счёта) и ристалища скрыты целиком, остаётся только читаемая сетка.
  // Активную вкладку на «Сетку» переводит страница, а не полоса вкладок —
  // здесь только сокращённый список.
  const visibleItems = isDemoMode ? items.filter(item => item.key === 'bracket') : items

  return (
    <nav className={s.tabs} aria-label="Разделы турнира">
      {visibleItems.map(item => {
        const isActive = item.key === active
        const body = (
          <>
            {item.label}
            {item.count != null && <span className={s.count}>{item.count}</span>}
          </>
        )
        // Активная вкладка — не ссылка: клик по ней никуда не ведёт, и курсор
        // должен сказать об этом заранее. Так же сделан переключатель номинаций.
        return isActive ? (
          <span key={item.key} className={`${s.tab} ${s.tabActive}`} aria-current="page" title={item.title}>
            {body}
          </span>
        ) : (
          <Link
            key={item.key}
            to={tournamentTabPath(tournamentId, item.key)}
            className={s.tab}
            title={item.title}
          >
            {body}
          </Link>
        )
      })}
    </nav>
  )
}
