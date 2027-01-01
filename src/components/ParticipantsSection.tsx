import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fightersApi } from '../api/fighters'
import { tournamentsApi } from '../api/tournaments'
import { apiErrorMessage } from '../api/client'
import type { Fighter, Tournament } from '../api/types'
import { participantClub, participantName } from '../api/types'
import { matchesSearch } from '../lib/search'
import { useParticipantActions } from './useParticipantActions'
import s from './ParticipantsSection.module.css'

type CheckInFilter = 'all' | 'in' | 'pending'

const FILTERS: { value: CheckInFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'in', label: 'Пришли' },
  { value: 'pending', label: 'Не отмечены' },
]

interface Props {
  tournament: Tournament
}

/**
 * Состав личного турнира: поиск, отметка явки, снятие и добавление бойца из базы.
 * Командный турнир заявляет команды — у него свой раздел (`TeamsSection`).
 */
export default function ParticipantsSection({ tournament }: Props) {
  const participants = tournament.participants
  const { remove, removePending, setCheckedIn } = useParticipantActions(tournament)

  const { data: allFighters } = useQuery({
    queryKey: ['fighters'],
    queryFn: () => fightersApi.list(),
  })

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CheckInFilter>('all')

  const fightersById = useMemo(
    () => new Map((allFighters ?? []).map(f => [f.id, f])),
    [allFighters],
  )

  const checkedInCount = participants.filter(p => p.checkedInAt).length

  const visible = participants.filter(p =>
    (filter === 'all' || (filter === 'in') === !!p.checkedInAt) &&
    matchesSearch(query, participantName(p), participantClub(p)))

  const registeredIds = new Set(participants.map(p => p.participantId))
  const available = (allFighters ?? []).filter(f => !registeredIds.has(f.id))

  return (
    <section>
      <div className={s.head}>
        <h2>Участники ({participants.length})</h2>
        {participants.length > 0 && (
          <span
            className={`badge ${checkedInCount === participants.length ? 'badge-ok' : 'badge-mute'}`}
            title="Сколько участников подтвердили явку на месте"
          >
            Явка: {checkedInCount} из {participants.length}
          </span>
        )}
      </div>

      {participants.length === 0 ? (
        <p className="empty">
          Участников нет. Добавьте бойцов из базы или из заявок Hemagon — без состава ни
          группы, ни сетку не собрать.
        </p>
      ) : (
        <>
          <div className={s.toolbar}>
            <input
              type="search"
              className={s.search}
              placeholder="Поиск по имени или клубу"
              value={query}
              onChange={e => setQuery(e.target.value)}
              aria-label="Поиск по участникам"
            />
            <div className={s.filters} role="group" aria-label="Фильтр по явке">
              {FILTERS.map(f => (
                <button
                  key={f.value}
                  type="button"
                  className="btn-quiet btn-sm btn-toggle"
                  aria-pressed={filter === f.value}
                  onClick={() => setFilter(f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="empty">Никто не подходит под поиск и фильтр.</p>
          ) : (
            <ul className={`card ${s.roster}`}>
              {visible.map(p => {
                const name = participantName(p)
                const checkedIn = !!p.checkedInAt
                const hemagonUser = fightersById.get(p.participantId)?.hemagonUsername
                return (
                  <li key={p.participantId} className={s.row}>
                    <span className={s.seed}>{p.seed != null ? `#${p.seed}` : '—'}</span>
                    <span className={s.name}>
                      {name}
                      {hemagonUser && (
                        <span className={s.source} title={`Связан с профилем Hemagon: ${hemagonUser}`}>
                          H
                        </span>
                      )}
                    </span>
                    <span className={s.club}>{participantClub(p)}</span>
                    <button
                      type="button"
                      className={`btn-quiet btn-sm btn-toggle ${s.checkIn}`}
                      aria-pressed={checkedIn}
                      onClick={() => setCheckedIn(p.participantId, !checkedIn)}
                      title={checkedIn
                        ? `Явка отмечена ${new Date(p.checkedInAt!).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}. Нажмите, чтобы снять отметку`
                        : 'Подтвердить, что участник пришёл'}
                    >
                      {checkedIn ? '✓ Пришёл' : 'Отметить явку'}
                    </button>
                    <button
                      type="button"
                      className={`btn-danger btn-sm ${s.remove}`}
                      onClick={() => remove(p.participantId, name)}
                      disabled={removePending}
                      title="Снять с турнира"
                    >
                      Снять
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}

      {available.length > 0 && <AddFighter tournament={tournament} available={available} />}
    </section>
  )
}

const PICKER_LIMIT = 8

/**
 * Добавление бойца из базы: поиск по мере ввода вместо выпадающего списка на
 * сотни строк. Выбор сразу заявляет бойца, фокус остаётся в поле — следующего
 * можно искать, не трогая мышь.
 */
function AddFighter({ tournament, available }: { tournament: Tournament; available: Fighter[] }) {
  const qc = useQueryClient()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  // Посев по умолчанию — следующий номер; ручная правка держится до добавления.
  const [seedOverride, setSeedOverride] = useState<string | null>(null)
  const seed = seedOverride ?? String(tournament.participants.length + 1)

  const matches = available.filter(f => matchesSearch(query, f.firstName, f.lastName, f.club))
  const shown = matches.slice(0, PICKER_LIMIT)

  const addMut = useMutation({
    mutationFn: (fighterId: string) =>
      tournamentsApi.addParticipant(tournament.id, fighterId, seed ? +seed : undefined),
    onSuccess: () => {
      setQuery('')
      setActive(0)
      setSeedOverride(null)
      qc.invalidateQueries({ queryKey: ['tournaments', tournament.id] })
      inputRef.current?.focus()
    },
  })

  const pick = (f: Fighter) => {
    setOpen(false)
    addMut.mutate(f.id)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive(i => Math.min(i + 1, shown.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(i => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (open && shown[active]) pick(shown[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const expanded = open && query.trim().length > 0

  return (
    <div className={s.add}>
      <label className="row">
        Посев
        <input
          type="number" min={1} value={seed}
          onChange={e => setSeedOverride(e.target.value)}
          placeholder="—"
          className={s.seedInput}
        />
      </label>
      <div className={s.picker}>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && shown[active] ? `${listId}-${active}` : undefined}
          placeholder={`Добавить бойца из базы — начните вводить имя или клуб (свободно ${available.length})`}
          value={query}
          onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          disabled={addMut.isPending}
        />
        {expanded && (
          <ul id={listId} role="listbox" className={s.options}>
            {shown.length === 0 && <li className={s.optionEmpty}>Никого не нашлось</li>}
            {shown.map((f, i) => (
              <li
                key={f.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={s.option}
                // mousedown, а не click: иначе blur поля закроет список раньше.
                onMouseDown={e => { e.preventDefault(); pick(f) }}
                onMouseEnter={() => setActive(i)}
              >
                <span>{f.lastName} {f.firstName}</span>
                {f.club && <span className={s.club}>{f.club}</span>}
              </li>
            ))}
            {matches.length > shown.length && (
              <li className={s.optionEmpty}>…и ещё {matches.length - shown.length}, уточните запрос</li>
            )}
          </ul>
        )}
      </div>
      {addMut.isError && (
        <span className="error">{apiErrorMessage(addMut.error, 'Не удалось добавить')}</span>
      )}
    </div>
  )
}
