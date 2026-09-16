import { useEffect } from 'react'

/**
 * Горячие клавиши пульта боя.
 *
 * ЗАЧЕМ. Секретарь ведёт бой двумя руками: одна на мыши, вторая на клавиатуре.
 * Укол в HEMA идёт очередями — три-четыре схода подряд за десяток секунд, — и
 * попадание мышью в кнопку «+1» между ними это время съедает.
 *
 * РАСКЛАДКА ПОВТОРЯЕТ ЭКРАН. Участник 1 — слева и синий, участник 2 — справа и
 * красный; это закреплено и на пульте, и на табло (`lib/sideColors.ts`).
 * Клавиши повторяют то же распределение по цифровому ряду:
 *
 *     1 2 3            5            7 8 9
 *   участник 1     обоюдный     участник 2
 *   (слева)                       (справа)
 *
 * Рука сама идёт влево за левого бойца и вправо за правого — то же движение,
 * что к кнопкам на экране. Shift снимает начисленное: Shift+2 — «снять 2».
 *
 * ПОЧЕМУ `e.code`, А НЕ `e.key`. На русской раскладке буквы дают другие
 * символы, и биндинг по `e.key` пришлось бы дублировать для каждой раскладки.
 * `e.code` — физическая клавиша, он одинаков всегда. По той же причине здесь
 * нет ни одной буквенной клавиши.
 */

export interface MatchHotkeyActions {
  addPoints: (side: 1 | 2, points: number) => void
  undoPoints: (side: 1 | 2, points: number) => void
  addDouble: () => void
  undoDouble: () => void
  /** Старт / Стоп / Продолжить — то же, что делает главная кнопка таймера. */
  toggleTimer: () => void
}

/** Клавиша начисления → сторона и количество очков. */
const SCORE_KEYS: Record<string, { side: 1 | 2; points: number }> = {
  Digit1: { side: 1, points: 1 },
  Digit2: { side: 1, points: 2 },
  Digit3: { side: 1, points: 3 },
  Digit7: { side: 2, points: 1 },
  Digit8: { side: 2, points: 2 },
  Digit9: { side: 2, points: 3 },
}

const DOUBLE_KEY = 'Digit5'
const TIMER_KEY = 'Space'

/** Подписи для `.kbd` на кнопках: раскладка объявляется здесь один раз. */
export const HOTKEY_LABELS = {
  score: { 1: { 1: '1', 2: '2', 3: '3' }, 2: { 1: '7', 2: '8', 3: '9' } },
  double: '5',
  timer: 'Space',
} as const

/** Ввод текста клавиши не перехватывают — иначе не написать заметку к сходу. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

/**
 * @param enabled Клавиши живут только пока бой идёт. В `Scheduled` и
 * `Completed` начислять нечего, а случайное нажатие по завершённому бою — это
 * исправленный результат, которого никто не заметил.
 */
export function useMatchHotkeys(enabled: boolean, actions: MatchHotkeyActions) {
  useEffect(() => {
    if (!enabled) return

    const onKey = (e: KeyboardEvent) => {
      // Ctrl/Alt/Cmd — комбинации браузера и системы, они не наши.
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (isEditable(e.target)) return

      const score = SCORE_KEYS[e.code]
      if (score) {
        e.preventDefault()
        if (e.shiftKey) actions.undoPoints(score.side, score.points)
        else actions.addPoints(score.side, score.points)
        return
      }

      if (e.code === DOUBLE_KEY) {
        e.preventDefault()
        if (e.shiftKey) actions.undoDouble()
        else actions.addDouble()
        return
      }

      if (e.code === TIMER_KEY) {
        // preventDefault безусловно: иначе пробел прокрутит страницу, а если
        // фокус остался на только что нажатой кнопке — нажмёт ещё и её.
        // Побочный эффект осознанный: пробел на пульте всегда означает
        // «старт/стоп», чем бы ни владел фокус. Кнопки при этом остаются
        // доступны с клавиатуры через Enter.
        e.preventDefault()
        if (e.shiftKey) return
        actions.toggleTimer()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // Действия пересобираются на каждый рендер компонента, но обработчик
    // обязан видеть свежие: он читает текущий счёт и статус мутаций.
  }, [enabled, actions])
}
