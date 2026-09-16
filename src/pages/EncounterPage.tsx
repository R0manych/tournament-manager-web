import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { encountersApi } from '../api/encounters'
import { tournamentsApi } from '../api/tournaments'
import { teamsApi } from '../api/teams'
import { groupEncountersByGroup, resolvePhaseGroups } from '../components/bracket/bracketUtils'
import { groupsApi } from '../api/groups'
import type { Match, MatchStatus, Team } from '../api/types'
import { participantName } from '../api/types'
import { openDisplayChannel } from '../lib/displayChannel'
import { setHallBoardMatch, useHallBoardMatchId } from '../components/display/useHallBoard'
import PisteAssign from '../components/PisteAssign'
import { usePistes } from '../components/usePistes'
import { pisteBoardPath } from '../lib/pisteBoard'
import { SIDE1, SIDE2 } from '../lib/sideColors'
import MatchStatusBadge from '../components/MatchStatusBadge'
import styles from './EncounterPage.module.css'

export default function EncounterPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()

  const { data: encounter, isLoading } = useQuery({
    queryKey: ['encounters', id],
    queryFn: () => encountersApi.get(id!),
    enabled: !!id,
    refetchOnWindowFocus: true,
    refetchInterval: q => (q.state.data?.status === 'InProgress' ? 5000 : false),
  })

  const { data: tournament } = useQuery({
    queryKey: ['tournaments', encounter?.tournamentId],
    queryFn: () => tournamentsApi.get(encounter!.tournamentId),
    enabled: !!encounter?.tournamentId,
  })

  const { data: teams } = useQuery({
    queryKey: ['teams', encounter?.tournamentId],
    queryFn: () => teamsApi.listByTournament(encounter!.tournamentId),
    enabled: !!encounter?.tournamentId,
  })

  const { data: format } = useQuery({
    queryKey: ['tournament-format', encounter?.tournamentId],
    queryFn: () => tournamentsApi.format.get(encounter!.tournamentId),
    enabled: !!encounter?.tournamentId,
    retry: (failureCount, error: unknown) =>
      (error as { status?: number })?.status !== 404 && failureCount < 2,
  })

  // Sibling encounters for in-group navigation ("→ следующая встреча в группе").
  const { data: allEncounters } = useQuery({
    queryKey: ['encounters', encounter?.tournamentId],
    queryFn: () => encountersApi.listByTournament(encounter!.tournamentId),
    enabled: !!encounter?.tournamentId,
  })

  const { data: savedGroups } = useQuery({
    queryKey: ['tournament-groups', encounter?.tournamentId],
    queryFn: () => groupsApi.list(encounter!.tournamentId),
    enabled: !!encounter?.tournamentId,
  })

  // Ристалища турнира: подпись площадки серии и ссылка на её табло. Пустой
  // список — турнир на одной площадке (docs/09 §3.3), тогда ничего не рисуется.
  const { data: pistes } = usePistes(encounter?.tournamentId)

  // Табло зала (АР-14): текущий боут серии — тот, что идёт, иначе первый
  // запланированный. Состояние таймера отсюда не вещается: им владеет карточка
  // боя, а табло без него берёт сдвиг из localStorage (B-3).
  const currentBoutId = (() => {
    const sorted = [...(encounter?.bouts ?? [])].sort(
      (a, b) => (a.boutNumber ?? 0) - (b.boutNumber ?? 0)
    )
    return (sorted.find(b => b.status === 'InProgress') ?? sorted.find(b => b.status === 'Scheduled'))?.id
  })()

  // Автопубликации `show` при открытии страницы больше нет (B-12, docs/09 §7):
  // зал переключается по кнопке, а не по тому, что открыл оператор. Канал нужен
  // только чтобы эту кнопку доставить уже открытым табло.
  const channelRef = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    channelRef.current = openDisplayChannel()
    return () => {
      channelRef.current?.close()
      channelRef.current = null
    }
  }, [])

  const encTournamentId = encounter?.tournamentId
  const hallBoardMatchId = useHallBoardMatchId(encTournamentId)
  // «На табло зала» — про серию целиком, а не про конкретный боут. Выбор
  // хранится боем (один ключ на турнир), поэтому кнопка считается нажатой,
  // пока в зале любой боут ЭТОЙ серии: иначе после каждого сыгранного боута
  // она показывала бы «Вывести», хотя зал всё ещё ведёт эту серию.
  const onHallBoard =
    hallBoardMatchId != null && (encounter?.bouts ?? []).some(b => b.id === hallBoardMatchId)

  function toggleHallBoard() {
    if (!encTournamentId) return
    if (onHallBoard) {
      setHallBoardMatch(encTournamentId, null, channelRef.current)
      return
    }
    if (!currentBoutId) return
    setHallBoardMatch(encTournamentId, currentBoutId, channelRef.current)
  }

  // Серия ведёт зал, но выведен там уже отыгранный боут: перецеливаем на
  // текущий. Без этого зал держался бы на завершённом бое до конца удержания
  // результата и только потом падал на «бой, начатый последним».
  useEffect(() => {
    if (!encTournamentId || !onHallBoard || !currentBoutId) return
    if (hallBoardMatchId === currentBoutId) return
    setHallBoardMatch(encTournamentId, currentBoutId, channelRef.current)
  }, [encTournamentId, onHallBoard, currentBoutId, hallBoardMatchId])

  const invalidate = () => qc.invalidateQueries({ queryKey: ['encounters', id] })

  const statusMut = useMutation({
    mutationFn: (s: MatchStatus) => encountersApi.setStatus(id!, s),
    onSuccess: invalidate,
    onError: (err: unknown) =>
      alert((err as { problem?: { detail?: string } })?.problem?.detail ?? 'Не удалось сменить статус встречи'),
  })

  const generateMut = useMutation({
    mutationFn: () => encountersApi.generateBouts(id!),
    onSuccess: invalidate,
    onError: (err: unknown) =>
      alert((err as { problem?: { detail?: string } })?.problem?.detail ?? 'Не удалось сгенерировать бои (укомплектованы ли составы?)'),
  })

  if (isLoading) return <p>Загрузка...</p>
  if (!encounter) return <p>Встреча не найдена</p>

  const teamName = (teamId: string) => {
    const p = tournament?.participants.find(x => x.participantId === teamId)
    if (p) return participantName(p)
    return teams?.find(t => t.id === teamId)?.name ?? teamId.slice(0, 8)
  }

  // fighterId → "First Last" from team rosters
  const fighterNames = new Map<string, string>()
  for (const t of teams ?? []) {
    for (const m of t.members) fighterNames.set(m.fighterId, `${m.firstName} ${m.lastName}`)
  }
  const fighterName = (fid?: string) => (fid ? fighterNames.get(fid) ?? fid.slice(0, 8) : '—')

  const name1 = teamName(encounter.participant1Id)
  const name2 = teamName(encounter.participant2Id)

  const bouts = [...encounter.bouts].sort((a, b) => (a.boutNumber ?? 0) - (b.boutNumber ?? 0))
  // Current bout: the one InProgress, else first Scheduled.
  const currentBout =
    bouts.find(b => b.status === 'InProgress') ?? bouts.find(b => b.status === 'Scheduled')

  const isScheduled = encounter.status === 'Scheduled'
  const isInProgress = encounter.status === 'InProgress'
  const isCompleted = encounter.status === 'Completed'
  const isDoubleLoss = encounter.status === 'DoubleLoss'

  const winnerName =
    encounter.winnerParticipantId === encounter.participant1Id ? name1
    : encounter.winnerParticipantId === encounter.participant2Id ? name2
    : null

  const team1 = teams?.find(t => t.id === encounter.participant1Id)
  const team2 = teams?.find(t => t.id === encounter.participant2Id)

  // Площадка серии: боуты идут на ней же (docs/09 §3.2).
  const encPiste = pistes?.find(p => p.id === encounter.pisteId)
  const encFinished =
    isCompleted || isDoubleLoss || encounter.status === 'Cancelled' ||
    encounter.status === 'WalkoverWin'

  // In-group encounter navigation: order the current group's encounters by the
  // round-robin schedule and find the previous/next sibling.
  const rrPhase = format?.phases.find(p => p.type === 'roundRobin' && !(p as any).seeding?.groups)
  const groups = rrPhase && tournament ? resolvePhaseGroups(rrPhase as any, tournament.participants, savedGroups) : []
  const grouped = groupEncountersByGroup(groups, allEncounters ?? [])
  const myGroup = grouped.find(g => g.encounters.some(e => e.id === encounter.id))
  const groupEncounters = myGroup?.encounters ?? []
  const myIdx = groupEncounters.findIndex(e => e.id === encounter.id)
  const prevEnc = myIdx > 0 ? groupEncounters[myIdx - 1] : null
  const nextEnc = myIdx >= 0 && myIdx < groupEncounters.length - 1 ? groupEncounters[myIdx + 1] : null
  const encLabel = (e: typeof encounter) => `${teamName(e.participant1Id)} – ${teamName(e.participant2Id)}`

  return (
    <div className={styles.page}>
      <div className="crumbs">
        <Link to={`/tournaments/${encounter.tournamentId}`}>
          ← {tournament?.name ?? 'Турнир'}
        </Link>
        {myGroup?.label != null && <span className="faint">· Группа {myGroup.label}</span>}
        {encPiste && (
          <a
            href={pisteBoardPath(encPiste.id)}
            target="_blank"
            rel="noopener"
            title="Табло площадки: показывает бой, идущий на этом ристалище, — вся серия идёт здесь же. Переоткрывать на каждый боут не нужно."
            style={{ color: 'var(--c-link)' }}
          >
            🖵 Табло ристалища «{encPiste.name}»
          </a>
        )}
        <a
          href={`/display/tournament/${encounter.tournamentId}`}
          target="_blank"
          rel="noopener"
          title="Табло зала: показывает бой, выведенный кнопкой «Вывести на табло зала», иначе начатый последним."
        >
          🖵 Табло зала (следует за выбором)
        </a>
        <span className="grow" />
        {prevEnc && (
          <Link to={`/encounters/${prevEnc.id}`} title={encLabel(prevEnc)}>
            ← {encLabel(prevEnc)}
          </Link>
        )}
        {prevEnc && nextEnc && <span className="crumbs-sep">|</span>}
        {nextEnc && (
          // Следующая встреча выделена, пока она не сыграна: это ближайшее
          // действие оператора, и по цвету видно, началась она или ждёт.
          <Link
            to={`/encounters/${nextEnc.id}`}
            title={encLabel(nextEnc)}
            style={{
              fontWeight:
                nextEnc.status !== 'Completed' && nextEnc.status !== 'DoubleLoss' ? 600 : undefined,
              color: nextEnc.status === 'Scheduled' ? 'var(--c-link)'
                : nextEnc.status === 'InProgress' ? 'var(--c-success)'
                : undefined,
            }}
          >
            {encLabel(nextEnc)} →
          </Link>
        )}
      </div>

      {/* Header: teams + aggregate score */}
      <div className={`card ${styles.score}`}>
        {/* Стороны те же, что в боутах ниже и на табло: команда 1 — синяя,
            команда 2 — красная. Боут наследует сторону от своей команды, поэтому
            судья видит один и тот же цвет от серии до карточки боя. */}
        <div className={`${styles.team} ${styles.team1}`} style={{ color: SIDE1.text }}>{name1}</div>
        <div className={styles.total}>
          <div className={styles.totalValue}>
            <span style={{ color: SIDE1.text }}>{encounter.score1}</span>
            <span className={styles.colon}>:</span>
            <span style={{ color: SIDE2.text }}>{encounter.score2}</span>
          </div>
          <div className={styles.limit}>до {encounter.targetTotalScore}</div>
        </div>
        <div className={styles.team} style={{ color: SIDE2.text }}>{name2}</div>
      </div>

      {/* Status + actions */}
      <div className="row" style={{ marginBottom: 'var(--sp-4)' }}>
        <MatchStatusBadge status={encounter.status} subject="encounter" />

        {/* Ристалище назначается серии целиком: она идёт на одной площадке от
            первого боута до tie-break (docs/09 §3.2, инвариант 54). */}
        <PisteAssign
          target={{
            kind: 'encounter',
            id: encounter.id,
            tournamentId: encounter.tournamentId,
            pisteId: encounter.pisteId,
          }}
          disabled={encFinished}
          disabledTitle="Встреча завершена: назначать площадку задним числом нечему"
          compact
        />

        {/* Явный вывод текущего боута на табло зала (B-12): открытая карточка
            серии сама по себе зал больше не переключает. */}
        {currentBoutId && (
          <button
            onClick={toggleHallBoard}
            title={
              onHallBoard
                ? 'Сейчас на табло зала текущий бой этой серии. Снять — зал вернётся к бою, начатому последним.'
                : 'Показать текущий бой этой серии на табло зала.'
            }
            className="btn-toggle"
            aria-pressed={onHallBoard}
          >
            {onHallBoard ? '● Сейчас на табло зала' : 'Вывести на табло зала'}
          </button>
        )}

        {isScheduled && bouts.length === 0 && (
          <button className="btn-primary" onClick={() => generateMut.mutate()} disabled={generateMut.isPending}>
            {generateMut.isPending ? '…' : '⚙ Сгенерировать бои (9)'}
          </button>
        )}
        {isScheduled && bouts.length > 0 && (
          <button className="btn-primary" onClick={() => statusMut.mutate('InProgress')} disabled={statusMut.isPending}>
            ▶ Начать встречу
          </button>
        )}
        {isInProgress && (
          <button
            onClick={() => {
              // Сервер закроет серию по текущей сумме и назначит победителя.
              // На незавершённых боутах это меняет таблицу группы, поэтому
              // спрашиваем — как и у кнопки двойного поражения рядом.
              const unfinished = encounter.bouts.filter(
                b => b.status === 'Scheduled' || b.status === 'InProgress'
              ).length
              if (unfinished > 0 && !window.confirm(
                `В серии ещё ${unfinished} несыгранных боёв. Завершить встречу сейчас?

` +
                'Победитель определится по текущему счёту, и результат уйдёт в таблицу группы.'
              )) return
              statusMut.mutate('Completed')
            }}
            disabled={statusMut.isPending}
            className="btn-primary"
          >
            ✓ Завершить встречу
          </button>
        )}
        {/* Двойное поражение серии целиком (АР-16): обе команды сняты. */}
        {(isScheduled || isInProgress) && (
          <button
            onClick={() => {
              if (!window.confirm(
                'Двойное поражение: победителя не будет, поражение засчитается обеим командам. ' +
                'Счёт серии и сыгранные бои сохранятся. Продолжить?'
              )) return
              statusMut.mutate('DoubleLoss')
            }}
            disabled={statusMut.isPending}
            className="btn-danger"
          >
            Двойное поражение
          </button>
        )}
        {(isCompleted || isDoubleLoss) && (
          <button onClick={() => statusMut.mutate('InProgress')} disabled={statusMut.isPending}>
            ↩ Вернуть в активную
          </button>
        )}
      </div>

      {/* Winner */}
      {isDoubleLoss && (
        <p className={`${styles.verdict} ${styles.verdictNone}`}>
          Двойное поражение — победителя нет, поражение засчитано обеим командам
        </p>
      )}
      {isCompleted && (
        <p className={`${styles.verdict} ${winnerName ? styles.verdictWin : 'muted'}`}>
          {winnerName ? `Победитель: ${winnerName}` : 'Ничья'}
        </p>
      )}

      {/* Tie-break section. Только у идущей серии: `requiresTieBreak` считается
          по счёту и боутам и статуса не знает, поэтому у серии, закрытой
          двойным поражением при ничейном счёте, под баннером «победителя нет»
          висело предложение доиграть — и кнопка работала. */}
      {encounter.requiresTieBreak && isInProgress && (
        <TieBreakSection
          encounterId={id!}
          team1={team1}
          team2={team2}
          name1={name1}
          name2={name2}
          onCreated={invalidate}
        />
      )}

      {/* Bouts list */}
      {bouts.length === 0 ? (
        <p className="empty">Бои ещё не сгенерированы.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th className={styles.numCol}>#</th>
              {/* Команда подписана цветом своей стороны и отбита им сверху:
                  колонка бойца читается как продолжение блока команды в шапке. */}
              <th style={{ color: SIDE1.text, borderTop: `3px solid ${SIDE1.line}` }}>{name1}</th>
              <th className={styles.scoreCol}>Счёт</th>
              <th style={{ color: SIDE2.text, borderTop: `3px solid ${SIDE2.line}` }}>{name2}</th>
              <th>Статус</th>
              <th className={styles.goCol} />
            </tr>
          </thead>
          <tbody>
            {bouts.map((b: Match) => {
              const isCurrent = currentBout?.id === b.id
              const isTieBreak = b.boutNumber === 10
              return (
                <tr key={b.id} className={isCurrent ? styles.current : undefined}>
                  <td className={`${styles.numCol}${isTieBreak ? ` ${styles.tbNum}` : ''}`}>
                    {isTieBreak ? 'ТБ' : b.boutNumber}
                  </td>
                  <td><Link to={`/matches/${b.id}`}>{fighterName(b.fighter1Id)}</Link></td>
                  <td className={styles.scoreCol}>
                    {b.status === 'Scheduled' ? 'vs' : `${b.score1} : ${b.score2}`}
                  </td>
                  <td><Link to={`/matches/${b.id}`}>{fighterName(b.fighter2Id)}</Link></td>
                  <td>
                    <MatchStatusBadge status={b.status} />
                    {isCurrent && <span className={styles.currentMark}>· текущий</span>}
                  </td>
                  <td className={styles.goCol}><Link to={`/matches/${b.id}`}>→</Link></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ─── Tie-break: pick one fighter from each team ─────────────────────────────

function TieBreakSection({
  encounterId, team1, team2, name1, name2, onCreated,
}: {
  encounterId: string
  team1?: Team
  team2?: Team
  name1: string
  name2: string
  onCreated: () => void
}) {
  const [f1, setF1] = useState('')
  const [f2, setF2] = useState('')

  const mut = useMutation({
    mutationFn: () =>
      encountersApi.createTieBreak(encounterId, { participant1Id: f1, participant2Id: f2 }),
    onSuccess: () => { setF1(''); setF2(''); onCreated() },
    onError: (err: unknown) =>
      alert((err as { problem?: { detail?: string } })?.problem?.detail ?? 'Не удалось создать tie-break'),
  })

  return (
    <div className={styles.tiebreak}>
      <h3>Ничья — нужен tie-break</h3>
      <p className={styles.tiebreakHint}>
        Выберите по одному бойцу от каждой команды для решающего боя (до первого touche, 60 секунд).
      </p>
      <div className="toolbar">
        <select value={f1} onChange={e => setF1(e.target.value)} className={styles.tiebreakPick}>
          <option value="">— {name1} —</option>
          {(team1?.members ?? []).map(m => (
            <option key={m.fighterId} value={m.fighterId}>{m.firstName} {m.lastName}</option>
          ))}
        </select>
        <span className="faint">vs</span>
        <select value={f2} onChange={e => setF2(e.target.value)} className={styles.tiebreakPick}>
          <option value="">— {name2} —</option>
          {(team2?.members ?? []).map(m => (
            <option key={m.fighterId} value={m.fighterId}>{m.firstName} {m.lastName}</option>
          ))}
        </select>
        <button className="btn-primary" disabled={!f1 || !f2 || mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? '…' : 'Создать tie-break'}
        </button>
      </div>
    </div>
  )
}
