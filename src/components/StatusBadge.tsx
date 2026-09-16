import { TOURNAMENT_STATUS_LABELS, type TournamentStatus } from '../api/types'

// Плашка статуса турнира. Отдельный компонент, потому что статус показывается
// в списке, в шапке турнира и в переключателе номинаций — три места, где он
// обязан выглядеть и называться одинаково.
//
// Цвет здесь дублирует подпись, а не заменяет её: статусов пять, различать их
// по оттенку человек за пультом не должен.
const BADGE_CLASS: Record<TournamentStatus, string> = {
  Draft: 'badge-draft',
  Scheduled: 'badge-scheduled',
  Active: 'badge-active',
  Completed: 'badge-completed',
  Cancelled: 'badge-cancelled',
}

// Короткие подписи для тесных мест: в списке колонка статуса стоит рядом с
// названием номинации, и «Черновик (настройка)» вытесняет её за край.
const SHORT_LABELS: Record<TournamentStatus, string> = {
  Draft: 'Черновик',
  Scheduled: 'Бои готовы',
  Active: 'Идёт',
  Completed: 'Завершён',
  Cancelled: 'Отменён',
}

interface Props {
  status: TournamentStatus
  /** Короткая подпись для списков; полная — в шапке турнира. */
  short?: boolean
}

export default function StatusBadge({ status, short = false }: Props) {
  const labels = short ? SHORT_LABELS : TOURNAMENT_STATUS_LABELS
  return (
    <span
      className={`badge ${BADGE_CLASS[status]}`}
      // Полная подпись остаётся доступной наведением, когда показана короткая.
      title={short ? TOURNAMENT_STATUS_LABELS[status] : undefined}
    >
      {labels[status] ?? status}
    </span>
  )
}
