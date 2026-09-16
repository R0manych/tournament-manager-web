import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useParams } from 'react-router-dom'
import { tournamentsApi } from '../api/tournaments'
import { matchesApi } from '../api/matches'
import { encountersApi } from '../api/encounters'
import EncountersSection from '../components/EncountersSection'
import TournamentHeader from '../components/TournamentHeader'
import TournamentTabs from '../components/TournamentTabs'
import type { Match, TournamentFormat, TournamentParticipant } from '../api/types'
import { participantName } from '../api/types'
import { buildBoutOrder, compareBoutOrder, describePlacement } from '../components/bracket/bracketUtils'
import MatchStatusBadge from '../components/MatchStatusBadge'
import PisteAssign from '../components/PisteAssign'
import { usePistes } from '../components/usePistes'
import { tournamentTabPath } from '../lib/tournamentTabs'
import { isDemoMode } from '../lib/demoMode'

function MatchRow({
  match,
  participants,
  format,
  boutNumber,
  hasPistes,
}: {
  match: Match
  participants: TournamentParticipant[]
  format: TournamentFormat | undefined
  /** Место в очереди боёв своей ячейки; нет у неразмещённых встреч. */
  boutNumber: number | undefined
  /** В турнире заведены площадки — только тогда есть колонка ристалища. */
  hasPistes: boolean
}) {
  const isBye = match.fighter2Id == null
  const f1 = participants.find(p => p.participantId === match.fighter1Id)
  const f2 = participants.find(p => p.participantId === match.fighter2Id)
  const n1 = f1 ? participantName(f1) : match.fighter1Id.slice(0, 8)
  const n2 = isBye ? '— (бай)' : (f2 ? participantName(f2) : (match.fighter2Id ?? '').slice(0, 8))
  // Ячейки нет у встреч, заведённых вручную, и у турниров, созданных до
  // размещений (инвариант 46) — тогда стадия неизвестна, и врать о ней нельзя.
  const where = describePlacement(match.placement, format)

  return (
    <tr>
      <td style={TD}>
        <Link to={`/matches/${match.id}`}>{n1}</Link>
      </td>
      <td style={{ ...TD, textAlign: 'center', fontWeight: 700, fontSize: '1.05em' }}>
        {isBye
          ? 'бай'
          : match.status === 'Scheduled'
            ? 'vs'
            : `${match.score1} : ${match.score2}`}
      </td>
      <td style={{ ...TD, color: isBye ? '#aaa' : undefined }}>
        {isBye ? n2 : <Link to={`/matches/${match.id}`}>{n2}</Link>}
      </td>
      {/* Фаза и ячейка переехали в подзаголовок блока, поэтому здесь номер боя
          в очереди, а не адрес ячейки: очередь — это то, в каком порядке бои
          вызывают на ристалище, и по ней же отсортирован список. Адрес ячейки
          остался в подсказке — по нему ищут встречу в сетке. */}
      <td style={{ ...TD, whiteSpace: 'nowrap', color: '#888', fontVariantNumeric: 'tabular-nums' }}>
        {where && boutNumber != null ? (
          <span title={`${where.phase} · ${where.cell} · пара ${where.pair} по сетке`}>
            {boutNumber}
          </span>
        ) : (
          <span style={{ color: '#bbb' }}>—</span>
        )}
      </td>
      <td style={{ ...TD, whiteSpace: 'nowrap' }}>
        <MatchStatusBadge status={match.status} />
      </td>
      {/* Назначение площадки прямо из строки: на турнире это делают пачкой,
          заходить ради этого в карточку каждого боя незачем (docs/09 §6.2). */}
      {hasPistes && (
        <td style={TD}>
          <PisteAssign
            target={{ kind: 'match', match }}
            disabled={match.status !== 'Scheduled' && match.status !== 'InProgress'}
            disabledTitle="Бой завершён: назначать площадку задним числом нечему"
            compact
          />
        </td>
      )}
      <td style={{ ...TD, color: '#888', fontSize: '0.85em', whiteSpace: 'nowrap' }}>
        {match.scheduledAt ? new Date(match.scheduledAt).toLocaleString('ru') : '—'}
      </td>
      <td style={TD}>
        <Link to={`/matches/${match.id}`}>→</Link>
      </td>
    </tr>
  )
}

// Блок таблицы = одна ячейка сетки: группа группового этапа, раунд плейофф,
// тур швейцарки. Встречи уже отсортированы `comparePlacements`, поэтому
// одноимённые идут подряд и блоки набираются одним проходом — пересортировка
// здесь сломала бы порядок пар внутри раунда.
interface CellChunk {
  key: string
  label: string
  phase?: string
  items: Match[]
}

const UNPLACED = '\0unplaced'

function chunkByCell(items: Match[], format: TournamentFormat | undefined): CellChunk[] {
  const chunks: CellChunk[] = []
  for (const match of items) {
    const p = match.placement
    // Ячейки нет — встреча заведена вручную или турнир создан до размещений
    // (инвариант 46). Такие идут одним блоком в конце, стадию им не выдумываем.
    const key = p ? `${p.phaseId}\0${p.roundId}` : UNPLACED
    const last = chunks[chunks.length - 1]
    if (last?.key === key) {
      last.items.push(match)
      continue
    }
    const where = describePlacement(p, format)
    chunks.push({
      key,
      label: where?.cell ?? 'Без стадии',
      phase: where?.phase,
      items: [match],
    })
  }
  return chunks
}

export default function TournamentMatchesPage() {
  const { id } = useParams<{ id: string }>()

  const { data: tournament, isLoading: tLoading } = useQuery({
    queryKey: ['tournaments', id],
    queryFn: () => tournamentsApi.get(id!),
    enabled: !!id,
  })

  const isTeam = tournament?.participantKind === 'Team'

  // Канонический ключ списка встреч турнира — `['tournament-matches', id]`
  // (B-7). Под `['matches', <uuid>]` живёт ОДНА встреча (`MatchPage`,
  // `MatchBoard`), и список под тем же префиксом не видел ни одной инвалидации
  // от генерации встреч и смены счёта: страница показывала устаревшие данные
  // до случайного рефетча по фокусу.
  const { data: matches, isLoading: mLoading } = useQuery({
    queryKey: ['tournament-matches', id],
    queryFn: ({ signal }) => matchesApi.listByTournament(id!, undefined, signal),
    // Team tournaments are navigated as encounters (team windows), not flat bouts.
    enabled: !!id && tournament != null && !isTeam,
  })

  // Ристалища турнира: пустой список — турнир на одной площадке (docs/09 §3.3),
  // и колонки назначения в списке тогда нет вовсе.
  const { data: pistes } = usePistes(id)

  // Формат даёт имена фазам и раундам: в размещении встречи лежат только их id.
  // 404 — законный ответ (формат не загружен), повторять запрос незачем.
  const { data: format } = useQuery({
    queryKey: ['tournament-format', id],
    queryFn: () => tournamentsApi.format.get(id!),
    enabled: !!id && tournament != null && !isTeam,
    retry: (failureCount, error: unknown) =>
      (error as { status?: number })?.status !== 404 && failureCount < 2,
  })

  // Серии — ради счётчика на вкладке: сам список рисует `EncountersSection`,
  // и ключ у запроса тот же, поэтому второго обращения к серверу не будет.
  const { data: teamEncounters } = useQuery({
    queryKey: ['encounters', id],
    queryFn: () => encountersApi.listByTournament(id!),
    enabled: !!id && isTeam,
  })

  const hasPistes = (pistes?.length ?? 0) > 0

  // Демо-режим — публичная витрина только для просмотра (docs/README-deploy.md,
  // «Демо-режим»): страница встреч даёт ввод счёта, назначение ристалищ и
  // создание встречи вручную — это отдельный маршрут, а не вкладка внутри
  // `TournamentDetailPage`, поэтому прячется своим редиректом на «Сетку».
  if (isDemoMode) return <Navigate to={tournamentTabPath(id!, 'bracket')} replace />

  if (tLoading) return <p>Загрузка...</p>
  if (!tournament) return <p>Турнир не найден</p>

  // Team tournament: list the team encounters; each opens the team-encounter window
  // (/encounters/:id) which in turn drills into per-pair bout windows (/matches/:id).
  // Шапка и полоса разделов те же, что на карточке турнира: список встреч —
  // такой же раздел, просто со своим адресом. Переходы статуса шапка здесь не
  // показывает — они живут на вкладке «Состав», рядом с тем, что меняют.
  const chrome = (
    <>
      <TournamentHeader tournament={tournament} />
      <TournamentTabs
        tournamentId={id!}
        active="matches"
        participantKind={tournament.participantKind}
        counts={{
          roster: tournament.participants.length,
          matches: isTeam ? teamEncounters?.length : tournament.matchesCount,
          pistes: pistes?.length,
        }}
      />
    </>
  )

  if (isTeam) {
    return (
      <div>
        {chrome}
        <EncountersSection tournamentId={id!} participants={tournament.participants} />
      </div>
    )
  }

  if (mLoading) return <p>Загрузка...</p>

  // Очередь боёв считается по всему списку сразу, до фильтров по статусу:
  // сыгранные бои занимают в ней свои места, иначе номера в секциях разъедутся.
  const boutOrder = buildBoutOrder(matches ?? [])

  // Порядок внутри каждой секции — порядок проведения: групповой этап группами,
  // плейофф по раундам, внутри ячейки по очереди боёв. Встречи без ячейки уходят
  // в конец и держат прежний порядок по времени (`sort` в JS стабилен).
  const byTime = [...(matches ?? [])].sort((a, b) =>
    (a.scheduledAt ?? a.createdAt).localeCompare(b.scheduledAt ?? b.createdAt)
  )
  const ordered = byTime.sort((a, b) => compareBoutOrder(a, b, format, boutOrder))

  const scheduled = ordered.filter(m => m.status === 'Scheduled')
  const inProgress = ordered.filter(m => m.status === 'InProgress')
  // Двойное поражение — завершённая встреча (АР-16), иначе она навсегда
  // осталась бы в незавершённых.
  const completed = ordered.filter(
    m => m.status === 'Completed' || m.status === 'WalkoverWin' || m.status === 'DoubleLoss'
  )
  const cancelled = ordered.filter(m => m.status === 'Cancelled')

  const groups: Array<{ label: string; items: Match[] }> = [
    { label: 'В процессе', items: inProgress },
    { label: 'Запланированы', items: scheduled },
    { label: 'Завершены', items: completed },
    { label: 'Отменены', items: cancelled },
  ].filter(g => g.items.length > 0)

  return (
    <div>
      {chrome}

      <div className="toolbar" style={{ marginBottom: 'var(--sp-4)' }}>
        <Link to={`/tournaments/${id}/matches/new`} className="btn">
          + Создать встречу
        </Link>
      </div>

      {!matches || matches.length === 0 ? (
        <p className="empty">
          Встреч пока нет. Соберите этап на вкладке «Сетка» или создайте встречу вручную.
        </p>
      ) : (
        groups.map(group => (
          <section key={group.label} style={{ marginBottom: 28 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '1em', color: '#555', fontWeight: 600 }}>
              {group.label} ({group.items.length})
            </h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.95em' }}>
              <thead>
                <tr style={{ background: '#f5f5f5' }}>
                  <th style={TH}>Боец 1</th>
                  <th style={{ ...TH, textAlign: 'center' }}>Счёт</th>
                  <th style={TH}>Боец 2</th>
                  <th style={TH} title="Порядок проведения боёв внутри стадии">№</th>
                  <th style={TH}>Статус</th>
                  {hasPistes && <th style={TH}>Ристалище</th>}
                  <th style={TH}>Время</th>
                  <th style={TH} />
                </tr>
              </thead>
              {chunkByCell(group.items, format).map(chunk => (
                <tbody key={chunk.key}>
                  <tr>
                    <th colSpan={hasPistes ? 8 : 7} style={SUBHEAD}>
                      {chunk.label}
                      {chunk.phase && (
                        <span style={SUBHEAD_MUTED}> · {chunk.phase}</span>
                      )}
                      <span style={SUBHEAD_MUTED}> · {chunk.items.length}</span>
                    </th>
                  </tr>
                  {chunk.items.map(m => (
                    <MatchRow
                      key={m.id}
                      match={m}
                      participants={tournament.participants}
                      format={format}
                      boutNumber={boutOrder.get(m.id)}
                      hasPistes={hasPistes}
                    />
                  ))}
                </tbody>
              ))}
            </table>
          </section>
        ))
      )}
    </div>
  )
}

const TH: React.CSSProperties = {
  border: '1px solid #ddd',
  padding: '5px 10px',
  textAlign: 'left',
  fontWeight: 600,
}

const TD: React.CSSProperties = {
  border: '1px solid #ddd',
  padding: '6px 10px',
}

// Подзаголовок блока. Разделяет не только фоном: верхняя граница толще границ
// строк, поэтому граница между группами видна и на плохом проекторе, и при
// печати в ч/б.
const SUBHEAD: React.CSSProperties = {
  border: '1px solid #ddd',
  borderTop: '3px solid #c9c9c9',
  padding: '8px 10px 6px',
  textAlign: 'left',
  background: '#fafafa',
  fontWeight: 700,
}

const SUBHEAD_MUTED: React.CSSProperties = {
  color: '#888',
  fontWeight: 400,
  fontSize: '0.85em',
}
