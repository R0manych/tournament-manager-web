import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fightersApi } from '../api/fighters'
import { hemagonApi } from '../api/hemagon'
import { tournamentsApi } from '../api/tournaments'
import { apiErrorMessage, isApiError } from '../api/client'
import type {
  Fighter, HemagonCandidate, HemagonRosterEntry, ImportConflict, ImportItem, ImportResult,
  Tournament, TournamentParticipant,
} from '../api/types'
import { matchesSearch, normalizeForSearch } from '../lib/search'
import { useParticipantActions } from './useParticipantActions'
import p from './ParticipantsSection.module.css'
import s from './HemagonRosterSection.module.css'

// ── Источник: турнир и номинация Hemagon ────────────────────────────────────

interface Source {
  slug: string
  nomination: string
}

// Привязка к номинации пишется на сервер только первым импортом (инвариант 60).
// До него выбранная номинация живёт в браузере — чтобы F5 не заставлял искать
// её заново. Это удобство, а не данные: потеря ничего не ломает.
const sourceKey = (tournamentId: string) => `zettel:hemagon-source:${tournamentId}`

function loadSource(tournamentId: string): Source | null {
  try {
    const raw = localStorage.getItem(sourceKey(tournamentId))
    return raw ? (JSON.parse(raw) as Source) : null
  } catch {
    return null
  }
}

function saveSource(tournamentId: string, source: Source | null) {
  try {
    if (source) localStorage.setItem(sourceKey(tournamentId), JSON.stringify(source))
    else localStorage.removeItem(sourceKey(tournamentId))
  } catch {
    /* приватное окно или запрет хранилища — просто не запомним */
  }
}

/** Слаг из ссылки `hemagon.com/tournament/{slug}/…` или сам слаг (спека §6.1). */
function slugFromInput(value: string): string {
  const trimmed = value.trim()
  const m = trimmed.match(/\/tournament\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : trimmed.replace(/^\/+|\/+$/g, '')
}

// ── Состояние строки ────────────────────────────────────────────────────────
// Считается на лету из справочника бойцов и состава турнира, а не берётся из
// `suggestion` ответа: ростер запрашивается у Hemagon редко, а состав меняется
// каждым щелчком на этой же странице. От сервера нужны только кандидаты по ФИО.

type Row =
  | { kind: 'team'; entry: HemagonRosterEntry }
  | { kind: 'registered'; entry: HemagonRosterEntry; fighter: Fighter; participant: TournamentParticipant }
  | { kind: 'linked'; entry: HemagonRosterEntry; fighter: Fighter }
  | { kind: 'new'; entry: HemagonRosterEntry; candidates: HemagonCandidate[] }

type RowFilter = 'all' | 'out' | 'in'

const ROW_FILTERS: { value: RowFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'out', label: 'Не в турнире' },
  { value: 'in', label: 'В турнире' },
]

const isApproved = (e: HemagonRosterEntry) => (e.state ?? '').toUpperCase() === 'APPROVED'

/** Имя, которое уйдёт в базу при создании, — или строка из заявки, если разобрать не вышло. */
const entryName = (e: HemagonRosterEntry) =>
  e.lastName || e.firstName ? [e.lastName, e.firstName].filter(Boolean).join(' ') : e.displayName

const CONFLICT_LABELS: Record<string, string> = {
  alreadyRegistered: 'уже в турнире',
  hemagonIdTaken: 'боец с этим профилем Hemagon уже есть в базе — обновите список заявок',
  fighterAlreadyLinked: 'выбранный боец уже связан с другим профилем Hemagon',
  fighterNotFound: 'выбранный боец не найден в базе',
  missingName: 'для нового бойца нужны имя и фамилия',
  invalidHemagonId: 'некорректный идентификатор Hemagon',
  duplicateInRequest: 'строка повторяется в запросе',
  unknownAction: 'неизвестное действие',
}

interface Props {
  tournament: Tournament
}

export default function HemagonRosterSection({ tournament }: Props) {
  const id = tournament.id
  const bound = tournament.hemagonTournamentId && tournament.hemagonNominationId
    ? { slug: tournament.hemagonTournamentId, nomination: tournament.hemagonNominationId }
    : null
  const [picked, setPicked] = useState<Source | null>(() => loadSource(id))
  const source = bound ?? picked

  const choose = (next: Source | null) => {
    saveSource(id, next)
    setPicked(next)
  }

  return (
    <section className={s.section}>
      <div className={p.head}>
        <h2>Заявки Hemagon</h2>
        {source && !bound && (
          <button type="button" className="btn-quiet btn-sm" onClick={() => choose(null)}>
            Сменить номинацию
          </button>
        )}
      </div>
      {source
        ? <Roster tournament={tournament} source={source} bound={!!bound} />
        : <SourcePicker onPick={choose} />}
    </section>
  )
}

// ── Выбор номинации ─────────────────────────────────────────────────────────

function SourcePicker({ onPick }: { onPick: (source: Source) => void }) {
  const [input, setInput] = useState('')
  const [slug, setSlug] = useState('')

  const { data, isFetching, error } = useQuery({
    queryKey: ['hemagon-tournament', slug],
    queryFn: ({ signal }) => hemagonApi.tournament(slug, signal),
    enabled: slug.length > 0,
    retry: false,
    staleTime: 10 * 60_000,
  })

  return (
    <div className={`card card-pad ${s.picker}`}>
      <p className={s.hint}>
        Вставьте ссылку на турнир в Hemagon — откроется список его номинаций. Запрос идёт
        через интернет: это подготовка накануне, а не работа в зале.
      </p>
      <form
        className={s.pickerForm}
        onSubmit={e => { e.preventDefault(); setSlug(slugFromInput(input)) }}
      >
        <input
          type="text"
          className="grow"
          placeholder="https://hemagon.com/tournament/winterhemacup-2025"
          value={input}
          onChange={e => setInput(e.target.value)}
          aria-label="Ссылка или слаг турнира Hemagon"
        />
        <button type="submit" className="btn-primary" disabled={!input.trim() || isFetching}>
          {isFetching ? 'Ищу…' : 'Найти'}
        </button>
      </form>

      {error && <p className="error">{apiErrorMessage(error, 'Не удалось получить турнир из Hemagon')}</p>}

      {data && (
        <div className={s.nominations}>
          <div className={s.hemagonTitle}>
            {data.title}
            {data.city && <span className="muted"> · {data.city}</span>}
          </div>
          {data.nominations.length === 0 && <p className="muted">В турнире нет номинаций.</p>}
          {data.nominations.map(n => (
            <button
              key={n.slug}
              type="button"
              className={`btn-quiet ${s.nomination}`}
              onClick={() => onPick({ slug: data.slug, nomination: n.slug })}
            >
              <span>{n.title}{n.weapon && <span className="muted"> · {n.weapon}</span>}</span>
              <span className="num muted">{n.requestsCount} заявок</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Таблица заявок ──────────────────────────────────────────────────────────

function Roster({ tournament, source, bound }: { tournament: Tournament; source: Source; bound: boolean }) {
  const id = tournament.id
  const qc = useQueryClient()
  const { remove, removePending, setCheckedIn } = useParticipantActions(tournament)

  const roster = useQuery({
    queryKey: ['hemagon-roster', id, source.slug, source.nomination],
    queryFn: ({ signal }) => hemagonApi.roster(source.slug, source.nomination, id, signal),
    retry: false,
    // Ростер — внешний сервис через интернет: не дёргаем его на каждый фокус
    // вкладки. Свежесть — по кнопке «Обновить».
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  })

  const { data: allFighters } = useQuery({
    queryKey: ['fighters'],
    queryFn: () => fightersApi.list(),
  })

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<RowFilter>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Решение по строке «похож на»: id бойца для связывания или `create`.
  // По умолчанию — создать: однофамильцы из одного клуба в HEMA обычны (спека §7.3).
  const [choice, setChoice] = useState<Record<string, string>>({})
  // Правка имени до создания — для строк, разобранных эвристикой.
  const [edits, setEdits] = useState<Record<string, { firstName: string; lastName: string }>>({})
  const [report, setReport] = useState<{ ok?: string; conflicts?: ImportConflict[]; error?: string } | null>(null)

  const rows = useMemo<Row[]>(() => {
    const byHemagonId = new Map(
      (allFighters ?? []).filter(f => f.hemagonId).map(f => [f.hemagonId!, f]))
    const participants = new Map(tournament.participants.map(x => [x.participantId, x]))
    return (roster.data?.entries ?? []).map(entry => {
      if (entry.isTeam) return { kind: 'team', entry }
      const fighter = byHemagonId.get(entry.hemagonId)
      if (fighter) {
        const participant = participants.get(fighter.id)
        return participant
          ? { kind: 'registered', entry, fighter, participant }
          : { kind: 'linked', entry, fighter }
      }
      // Кандидат, которого с тех пор связали с другим профилем, больше не кандидат.
      const candidates = (entry.suggestion.candidates ?? [])
        .filter(c => !(allFighters ?? []).some(f => f.id === c.fighterId && f.hemagonId))
      return { kind: 'new', entry, candidates }
    })
  }, [roster.data, allFighters, tournament.participants])

  const importMut = useMutation({
    mutationFn: async ({ rows: batch, checkIn }: { rows: Row[]; checkIn: boolean }) => {
      const items: ImportItem[] = []
      const fighterOf = new Map<string, string>()
      for (const row of batch) {
        const e = row.entry
        if (row.kind === 'linked') {
          items.push({ action: 'link', hemagonId: e.hemagonId, username: e.username, fighterId: row.fighter.id })
          fighterOf.set(e.hemagonId, row.fighter.id)
        } else if (row.kind === 'new') {
          const linkTo = choice[e.hemagonId]
          if (linkTo && linkTo !== 'create') {
            items.push({ action: 'link', hemagonId: e.hemagonId, username: e.username, fighterId: linkTo })
            fighterOf.set(e.hemagonId, linkTo)
          } else {
            const edit = edits[e.hemagonId]
            items.push({
              action: 'create',
              hemagonId: e.hemagonId,
              username: e.username,
              firstName: (edit?.firstName ?? e.firstName ?? '').trim(),
              lastName: (edit?.lastName ?? e.lastName ?? '').trim(),
              club: e.club,
            })
          }
        }
      }

      const result = await hemagonApi.import(id, {
        source: { hemagonTournament: source.slug, hemagonNomination: source.nomination },
        // Первый импорт закрепляет номинацию за турниром (инвариант 60).
        bindTournament: !bound,
        items,
      })

      let checkedIn = 0
      if (checkIn) {
        for (const c of result.created) fighterOf.set(c.hemagonId, c.fighterId)
        for (const fighterId of fighterOf.values()) {
          await tournamentsApi.checkIn(id, fighterId)
          checkedIn++
        }
      }
      return { result, checkedIn }
    },
    onSuccess: ({ result, checkedIn }) => {
      setSelected(new Set())
      const parts = [`Добавлено в турнир: ${result.registered}`]
      if (result.created.length) parts.push(`новых бойцов: ${result.created.length}`)
      if (result.linked.length) parts.push(`связано с базой: ${result.linked.length}`)
      if (checkedIn) parts.push(`явка отмечена: ${checkedIn}`)
      setReport({ ok: parts.join(', '), conflicts: result.conflicts.length ? result.conflicts : undefined })
    },
    onError: (err: unknown) => {
      // 409 с телом импорта — блокирующие конфликты, не применено ничего.
      const body = isApiError(err) ? (err.problem as Partial<ImportResult>) : undefined
      if (body?.conflicts?.length) {
        setReport({ error: 'Ничего не добавлено — исправьте строки и повторите:', conflicts: body.conflicts })
      } else {
        setReport({ error: apiErrorMessage(err, 'Импорт не удался') })
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['tournaments', id] })
      qc.invalidateQueries({ queryKey: ['fighters'] })
    },
  })

  if (roster.isLoading) return <p className="muted">Загружаю заявки из Hemagon…</p>
  if (roster.error) {
    return (
      <div className={s.failed}>
        <p className="error">{apiErrorMessage(roster.error, 'Не удалось получить заявки из Hemagon')}</p>
        <button type="button" className="btn-quiet btn-sm" onClick={() => roster.refetch()}>Повторить</button>
      </div>
    )
  }
  if (!roster.data) return null

  const data = roster.data
  const inTournament = rows.filter(r => r.kind === 'registered')
  const checkedInCount = inTournament.filter(r => r.kind === 'registered' && r.participant.checkedInAt).length
  const actionable = (r: Row) => r.kind === 'linked' || r.kind === 'new'

  const visible = rows.filter(r => {
    if (filter === 'in' && r.kind !== 'registered') return false
    if (filter === 'out' && r.kind === 'registered') return false
    return matchesSearch(query, entryName(r.entry), r.entry.displayName, r.entry.club,
      r.kind === 'registered' || r.kind === 'linked' ? `${r.fighter.lastName} ${r.fighter.firstName}` : '')
  })
  const visibleActionable = visible.filter(actionable)
  const allVisibleSelected = visibleActionable.length > 0 &&
    visibleActionable.every(r => selected.has(r.entry.hemagonId))

  const toggle = (hemagonId: string) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(hemagonId)) next.delete(hemagonId)
    else next.add(hemagonId)
    return next
  })

  // «Выбрать все» не берёт неподтверждённые заявки: неподтверждённая заявка —
  // не то же самое, что участник (спека §7.5). Их отмечают по одной, осознанно.
  const toggleAll = () => setSelected(allVisibleSelected
    ? new Set()
    : new Set(visibleActionable.filter(r => isApproved(r.entry)).map(r => r.entry.hemagonId)))

  const selectedRows = rows.filter(r => actionable(r) && selected.has(r.entry.hemagonId))
  const run = (batch: Row[], checkIn: boolean) => {
    setReport(null)
    importMut.mutate({ rows: batch, checkIn })
  }

  return (
    <>
      <div className={s.meta}>
        <span className="chip">{data.nomination.title}</span>
        <span className="muted">{data.tournament.title}</span>
        <span className="faint">
          · заявлено {rows.length}, в турнире {inTournament.length}, явка {checkedInCount}
        </span>
        <span className="grow" />
        <span className="faint" title="Когда список получен из Hemagon">
          {new Date(data.fetchedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
        </span>
        <button
          type="button"
          className="btn-quiet btn-sm"
          onClick={() => roster.refetch()}
          disabled={roster.isFetching}
        >
          {roster.isFetching ? '…' : '⟳ Обновить'}
        </button>
      </div>

      {!bound && (
        <p className={s.hint}>
          Номинация закрепится за турниром при первом добавлении участника — после этого её не сменить.
        </p>
      )}
      {data.degraded && (
        <p className={s.warn}>
          Часть профилей Hemagon не загрузилась — имена в строках с пометкой «проверьте имя»
          разобраны автоматически. Поправьте их перед добавлением.
        </p>
      )}

      <div className={p.toolbar}>
        <input
          type="search"
          className={p.search}
          placeholder="Поиск по заявкам"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="Поиск по заявкам Hemagon"
        />
        <div className={p.filters} role="group" aria-label="Фильтр заявок">
          {ROW_FILTERS.map(f => (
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

      {report && (
        <div className={report.error ? 'error' : s.ok} role="status">
          {report.error ?? report.ok}
          {report.conflicts && (
            <ul className={s.conflicts}>
              {report.conflicts.map(c => {
                const row = rows.find(r => r.entry.hemagonId === c.hemagonId)
                return (
                  <li key={`${c.hemagonId}-${c.reason}`}>
                    {row ? entryName(row.entry) : c.hemagonId}: {CONFLICT_LABELS[c.reason] ?? c.details}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="empty">В номинации нет заявок.</p>
      ) : visible.length === 0 ? (
        <p className="empty">Никто не подходит под поиск и фильтр.</p>
      ) : (
        <div className={`card ${s.tableWrap}`}>
          <table className={s.table}>
            <thead>
              <tr>
                <th className={s.check}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleAll}
                    disabled={visibleActionable.length === 0}
                    aria-label="Выбрать все подтверждённые заявки"
                  />
                </th>
                <th>Боец</th>
                <th>Клуб</th>
                <th>Заявка</th>
                <th>В Zettel</th>
                <th className={s.actionsHead}>Действия</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <RosterRow
                  key={row.entry.hemagonId}
                  row={row}
                  selected={selected.has(row.entry.hemagonId)}
                  onToggle={() => toggle(row.entry.hemagonId)}
                  choice={choice[row.entry.hemagonId] ?? 'create'}
                  onChoice={v => setChoice(c => ({ ...c, [row.entry.hemagonId]: v }))}
                  edit={edits[row.entry.hemagonId]}
                  onEdit={v => setEdits(c => ({ ...c, [row.entry.hemagonId]: v }))}
                  busy={importMut.isPending}
                  onAdd={checkIn => run([row], checkIn)}
                  onCheckIn={(pid, on) => setCheckedIn(pid, on)}
                  onRemove={(pid, name) => remove(pid, name)}
                  removePending={removePending}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedRows.length > 0 && (
        <div className={s.bulk}>
          <span>Выбрано: {selectedRows.length}</span>
          <button
            type="button"
            className="btn-primary"
            onClick={() => run(selectedRows, false)}
            disabled={importMut.isPending}
          >
            {importMut.isPending ? '…' : `Добавить в турнир (${selectedRows.length})`}
          </button>
          <button
            type="button"
            className="btn-quiet"
            onClick={() => run(selectedRows, true)}
            disabled={importMut.isPending}
            title="Добавить в турнир и сразу подтвердить явку"
          >
            Добавить и отметить явку
          </button>
          <button type="button" className="btn-quiet btn-sm" onClick={() => setSelected(new Set())}>
            Снять выбор
          </button>
        </div>
      )}
    </>
  )
}

interface RowProps {
  row: Row
  selected: boolean
  onToggle: () => void
  choice: string
  onChoice: (value: string) => void
  edit?: { firstName: string; lastName: string }
  onEdit: (value: { firstName: string; lastName: string }) => void
  busy: boolean
  onAdd: (checkIn: boolean) => void
  onCheckIn: (participantId: string, checkedIn: boolean) => void
  onRemove: (participantId: string, name: string) => void
  removePending: boolean
}

function RosterRow({
  row, selected, onToggle, choice, onChoice, edit, onEdit, busy, onAdd, onCheckIn, onRemove, removePending,
}: RowProps) {
  const e = row.entry
  const approved = isApproved(e)
  const canAdd = row.kind === 'linked' || row.kind === 'new'
  // Имя правится, только если создаём нового бойца и разбор имени ненадёжен.
  const creating = row.kind === 'new' && choice === 'create'
  const nameSuspect = creating && (e.nameSource === 'split' || !e.firstName || !e.lastName)
  const firstName = edit?.firstName ?? e.firstName ?? ''
  const lastName = edit?.lastName ?? e.lastName ?? ''
  const missingName = creating && (!firstName.trim() || !lastName.trim())

  return (
    <tr className={row.kind === 'registered' ? s.inTournament : undefined}>
      <td className={s.check}>
        {canAdd && (
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            aria-label={`Выбрать ${entryName(e)}`}
          />
        )}
      </td>
      <td>
        {nameSuspect ? (
          <div className={s.nameEdit}>
            <input
              type="text" value={lastName} placeholder="Фамилия" aria-label="Фамилия"
              onChange={ev => onEdit({ firstName, lastName: ev.target.value })}
            />
            <input
              type="text" value={firstName} placeholder="Имя" aria-label="Имя"
              onChange={ev => onEdit({ firstName: ev.target.value, lastName })}
            />
            <span className={s.sub} title="Так заявка записана в Hemagon">
              проверьте имя · {e.displayName}
            </span>
          </div>
        ) : row.kind === 'registered' || row.kind === 'linked' ? (
          <>
            <div>{row.fighter.lastName} {row.fighter.firstName}</div>
            {normalizeForSearch(entryName(e)) !== normalizeForSearch(`${row.fighter.lastName} ${row.fighter.firstName}`) && (
              <div className={s.sub} title="Так заявка записана в Hemagon">в Hemagon: {e.displayName}</div>
            )}
          </>
        ) : (
          <div>{entryName(e)}</div>
        )}
      </td>
      <td className={s.club}>{e.club}</td>
      <td>
        <span className={`badge ${approved ? 'badge-ok' : 'badge-warn'}`}>
          {approved ? 'подтверждена' : (e.state ?? 'нет статуса').toLowerCase()}
        </span>
        {e.paid && <span className={s.sub}> оплачена</span>}
      </td>
      <td>
        {row.kind === 'registered' && <span className="badge badge-info">В турнире</span>}
        {row.kind === 'linked' && <span className="badge badge-mute" title="Боец уже есть в базе Zettel">В базе</span>}
        {row.kind === 'team' && <span className="badge badge-warn">Команда — не поддерживается</span>}
        {row.kind === 'new' && (row.candidates.length === 0 ? (
          <span className="faint">Новый боец</span>
        ) : (
          <select
            value={choice}
            onChange={ev => onChoice(ev.target.value)}
            className={s.choice}
            aria-label="Создать нового бойца или связать с существующим"
          >
            <option value="create">Создать нового бойца</option>
            {row.candidates.map(c => (
              <option key={c.fighterId} value={c.fighterId}>
                Это {c.lastName} {c.firstName}{c.club ? ` (${c.club})` : ''}{c.clubConfirms ? ' ✓ клуб' : ''}
              </option>
            ))}
          </select>
        ))}
      </td>
      <td className={s.actions}>
        {row.kind === 'registered' && (
          <>
            <button
              type="button"
              className="btn-quiet btn-sm btn-toggle"
              aria-pressed={!!row.participant.checkedInAt}
              onClick={() => onCheckIn(row.participant.participantId, !row.participant.checkedInAt)}
            >
              {row.participant.checkedInAt ? '✓ Пришёл' : 'Отметить явку'}
            </button>
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => onRemove(row.participant.participantId, `${row.fighter.firstName} ${row.fighter.lastName}`)}
              disabled={removePending}
              title="Снять с турнира. Боец и связь с Hemagon остаются в базе — вернуть можно отсюда же"
            >
              Снять
            </button>
          </>
        )}
        {canAdd && (
          <>
            <button
              type="button"
              className="btn-quiet btn-sm"
              onClick={() => onAdd(false)}
              disabled={busy || missingName}
              title={missingName ? 'Укажите имя и фамилию' : 'Добавить в участники турнира'}
            >
              Добавить
            </button>
            <button
              type="button"
              className="btn-quiet btn-sm"
              onClick={() => onAdd(true)}
              disabled={busy || missingName}
              title="Добавить в участники и сразу подтвердить явку"
            >
              Пришёл
            </button>
          </>
        )}
      </td>
    </tr>
  )
}
