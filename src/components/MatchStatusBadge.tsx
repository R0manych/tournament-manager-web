import type { MatchStatus } from '../api/types'

// Плашка статуса боя и серии — вторая половина `StatusBadge`, у которого свой
// набор статусов (турнир) и своя схема подписей.
//
// Заведена потому, что до неё те же шесть статусов жили в трёх файлах тремя
// словарями и назывались по-разному: «В процессе» в списке встреч, «Идёт» в
// секции групп, «Идёт бой» на пульте. Оператор видит эти экраны подряд и
// вправе считать, что разные слова означают разное.
//
// Цвет, как и у турнирного значка, дублирует подпись, а не заменяет её:
// «тех. победа» и «завершён» — оба результат, различать их по оттенку нельзя.
const TONE: Record<MatchStatus, string> = {
  Scheduled: 'badge-info',
  InProgress: 'badge-ok',
  Completed: 'badge-mute',
  Cancelled: 'badge-alert',
  // Победа без боя — всё-таки победа, поэтому зелёная. От «завершён» её
  // отличает подпись.
  WalkoverWin: 'badge-ok',
  DoubleLoss: 'badge-alert',
}

// Род подписи задаётся тем, к чему она относится: бой — мужской, встреча —
// женский. Слово в интерфейсе рядом с плашкой стоит («Бой 3», «Встреча»), и
// «Запланирована» под заголовком «Бой» читается как чужая строка.
const MATCH_LABELS: Record<MatchStatus, string> = {
  Scheduled: 'Запланирован',
  InProgress: 'Идёт',
  Completed: 'Завершён',
  Cancelled: 'Отменён',
  WalkoverWin: 'Тех. победа',
  DoubleLoss: 'Двойное поражение',
}

const ENCOUNTER_LABELS: Record<MatchStatus, string> = {
  Scheduled: 'Запланирована',
  InProgress: 'Идёт',
  Completed: 'Завершена',
  Cancelled: 'Отменена',
  WalkoverWin: 'Тех. победа',
  DoubleLoss: 'Двойное поражение',
}

// Развёрнутое объяснение — наведением, а не в подписи: плашка стоит в колонке
// таблицы, и длинная строка выдавливает соседей за край.
const TITLES: Partial<Record<MatchStatus, string>> = {
  WalkoverWin: 'Бай: победа присуждена без боя — сопернику некого было выставить',
  DoubleLoss: 'Победителя нет, поражение засчитано обеим сторонам',
}

interface Props {
  status: MatchStatus
  /** `encounter` — женский род подписи: командная встреча, а не отдельный бой. */
  subject?: 'match' | 'encounter'
}

export default function MatchStatusBadge({ status, subject = 'match' }: Props) {
  const labels = subject === 'encounter' ? ENCOUNTER_LABELS : MATCH_LABELS
  return (
    <span className={`badge ${TONE[status]}`} title={TITLES[status]}>
      {labels[status] ?? status}
    </span>
  )
}
