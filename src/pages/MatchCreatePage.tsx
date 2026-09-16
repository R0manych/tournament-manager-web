import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { tournamentsApi } from '../api/tournaments'
import { matchesApi } from '../api/matches'
import { apiErrorMessage } from '../api/client'
import type { CreateMatchRequest } from '../api/types'
import { participantName } from '../api/types'
import { tournamentTabPath } from '../lib/tournamentTabs'
import { isDemoMode } from '../lib/demoMode'
import styles from './MatchCreatePage.module.css'

// Ручное создание встречи (ФТ-2.1): два участника, при желании время и
// оверрайды таймера и лимитов. Ячейки сетки у такой встречи нет — она законна
// и без неё (инвариант 46), в списке встреч идёт блоком «Без стадии».
//
// Бай отсюда не заводится, хотя `fighter2Id` на сервере необязателен: встреча
// без второго участника сразу становится тех. победой, и случайно
// недовыбранный соперник молча отдал бы бой. Баи дают генераторы этапов.
export default function MatchCreatePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [fighter1Id, setFighter1Id] = useState('')
  const [fighter2Id, setFighter2Id] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [roundDuration, setRoundDuration] = useState('')
  const [maxDoubles, setMaxDoubles] = useState('')
  const [maxWarnings, setMaxWarnings] = useState('')

  const { data: tournament, isLoading } = useQuery({
    queryKey: ['tournaments', id],
    queryFn: () => tournamentsApi.get(id!),
    enabled: !!id,
  })

  const mut = useMutation({
    mutationFn: () => {
      const payload: CreateMatchRequest = {
        fighter1Id,
        fighter2Id,
        // `datetime-local` — местное время без зоны; серверу уходит UTC.
        ...(scheduledAt && { scheduledAt: new Date(scheduledAt).toISOString() }),
        ...(roundDuration !== '' && { roundDurationSeconds: Number(roundDuration) }),
        ...(maxDoubles !== '' && { maxDoubles: Number(maxDoubles) }),
        ...(maxWarnings !== '' && { maxWarnings: Number(maxWarnings) }),
      }
      return matchesApi.create(id!, payload)
    },
    onSuccess: created => {
      qc.invalidateQueries({ queryKey: ['tournament-matches', id] })
      // Первая встреча переводит турнир Draft → Scheduled, и счётчик на вкладке
      // «Бои» берётся из турнира.
      qc.invalidateQueries({ queryKey: ['tournaments', id] })
      navigate(`/matches/${created.id}`)
    },
  })

  if (isLoading) return <p>Загрузка...</p>
  if (!tournament) return <p>Турнир не найден</p>

  // Ручное создание встречи — чистая запись, и страница со списком встреч,
  // откуда сюда обычно попадают, в демо-режиме уже недоступна (редирект на
  // «Сетку»). Закрываем и прямой адрес тем же флагом.
  if (isDemoMode) return <Navigate to={tournamentTabPath(id!, 'bracket')} replace />

  const backTo = `/tournaments/${id}/matches`
  const crumbs = (
    <div className="crumbs">
      <Link to={backTo}>← Встречи</Link>
      <span className="faint">· {tournament.name}</span>
    </div>
  )

  // Командный турнир ведётся сериями `Encounter`: одиночная встреча
  // «команда против команды» отсюда в UI нигде бы не отобразилась.
  if (tournament.participantKind === 'Team') {
    return (
      <div className={styles.page}>
        {crumbs}
        <h1>Новая встреча</h1>
        <p className="empty">
          В командном турнире встречи — это серии команд. Создайте серию в{' '}
          <Link to={backTo}>списке встреч</Link>.
        </p>
      </div>
    )
  }

  const participants = [...tournament.participants].sort((a, b) =>
    participantName(a).localeCompare(participantName(b), 'ru')
  )

  if (participants.length < 2) {
    return (
      <div className={styles.page}>
        {crumbs}
        <h1>Новая встреча</h1>
        <p className="empty">
          Для встречи нужны хотя бы два участника.{' '}
          <Link to={`/tournaments/${id}`}>Добавьте их в состав</Link>.
        </p>
      </div>
    )
  }

  const canSubmit = !!fighter1Id && !!fighter2Id && fighter1Id !== fighter2Id && !mut.isPending

  // Пусто — наследуется от турнира: у встречи без ячейки нет оверрайдов раунда
  // формата, между боем и турниром ничего не стоит (`MatchMappingExtensions`).
  const inherited = (value: number | undefined) =>
    value != null ? `как в турнире: ${value}` : 'в турнире не задано'

  return (
    <div className={styles.page}>
      {crumbs}
      <h1>Новая встреча</h1>

      <form
        className={styles.form}
        onSubmit={e => {
          e.preventDefault()
          if (canSubmit) mut.mutate()
        }}
      >
        <div className={styles.pair}>
          <label className={styles.field}>
            Боец 1 *
            <select required value={fighter1Id} onChange={e => setFighter1Id(e.target.value)}>
              <option value="">— выберите —</option>
              {participants.map(p => (
                <option
                  key={p.participantId}
                  value={p.participantId}
                  disabled={p.participantId === fighter2Id}
                >
                  {participantName(p)}
                </option>
              ))}
            </select>
          </label>
          <span className={styles.vs}>vs</span>
          <label className={styles.field}>
            Боец 2 *
            <select required value={fighter2Id} onChange={e => setFighter2Id(e.target.value)}>
              <option value="">— выберите —</option>
              {participants.map(p => (
                <option
                  key={p.participantId}
                  value={p.participantId}
                  disabled={p.participantId === fighter1Id}
                >
                  {participantName(p)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className={styles.field}>
          Время
          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={e => setScheduledAt(e.target.value)}
            className={styles.time}
          />
        </label>

        <details>
          <summary className={styles.summary}>Настройки боя</summary>
          <p className="faint">Пустое поле — значение турнира.</p>
          <div className={styles.settings}>
            <label className={styles.field}>
              Длительность раунда, сек
              <input
                type="number"
                min={1}
                value={roundDuration}
                onChange={e => setRoundDuration(e.target.value)}
                placeholder={tournament.defaultRoundDurationSeconds?.toString()}
              />
              <span className="faint">{inherited(tournament.defaultRoundDurationSeconds)}</span>
            </label>
            <label className={styles.field}>
              Макс. обоюдных
              <input
                type="number"
                min={0}
                value={maxDoubles}
                onChange={e => setMaxDoubles(e.target.value)}
                placeholder={tournament.defaultMaxDoubles?.toString()}
              />
              <span className="faint">{inherited(tournament.defaultMaxDoubles)}</span>
            </label>
            <label className={styles.field}>
              Макс. предупреждений
              <input
                type="number"
                min={0}
                value={maxWarnings}
                onChange={e => setMaxWarnings(e.target.value)}
                placeholder={tournament.defaultMaxWarnings?.toString()}
              />
              <span className="faint">{inherited(tournament.defaultMaxWarnings)}</span>
            </label>
          </div>
        </details>

        {mut.isError && (
          <p className="error" role="alert">
            {apiErrorMessage(mut.error, 'Не удалось создать встречу')}
          </p>
        )}

        <div className="toolbar">
          <button type="submit" className="btn-primary" disabled={!canSubmit}>
            {mut.isPending ? 'Создание…' : 'Создать встречу'}
          </button>
          <Link to={backTo} className="btn btn-quiet">
            Отмена
          </Link>
        </div>
      </form>
    </div>
  )
}
