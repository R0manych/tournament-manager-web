import { useMutation, useQueryClient } from '@tanstack/react-query'
import { tournamentsApi } from '../api/tournaments'
import { apiErrorMessage } from '../api/client'
import type { Tournament } from '../api/types'

/**
 * Снятие участника и отметка явки — общие для состава турнира и для таблицы
 * заявок Hemagon: одно и то же действие с двух экранов не должно вести себя
 * по-разному (подтверждение, инвалидация).
 */
export function useParticipantActions(tournament: Tournament) {
  const qc = useQueryClient()
  const id = tournament.id
  const key = ['tournaments', id]

  const removeMut = useMutation({
    mutationFn: (participantId: string) => tournamentsApi.removeParticipant(id, participantId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key })
      // Состав сохранённых групп сервер при снятии не чистит — расхождение
      // считает `savedGroupsDrift`, и панель групп обязана его перечитать.
      qc.invalidateQueries({ queryKey: ['tournament-groups', id] })
    },
    onError: (err: unknown) => alert(apiErrorMessage(err, 'Не удалось снять участника')),
  })

  /** Снять с турнира. Вне черновика — только после подтверждения. */
  const remove = (participantId: string, name: string) => {
    // Вне черновика снятие — не правка списка, а вмешательство в идущий турнир:
    // бои снятого остаются, а заявить его обратно можно только новым участником,
    // который в сохранённые группы уже не вернётся. Спрашиваем.
    if (tournament.status !== 'Draft' && !window.confirm(
      `Снять «${name}» с турнира?\n\n` +
      'Турнир уже не в черновике: созданные бои этого участника останутся в списке ' +
      'встреч — их придётся отменить вручную. Повторная заявка создаст нового ' +
      'участника, и в сохранённый состав групп он сам не вернётся.'
    )) return
    removeMut.mutate(participantId)
  }

  // Явку отмечают у стола регистрации подряд, по одному человеку, — ждать
  // ответа сервера на каждый щелчок нельзя. Отметка ставится в кэш сразу и
  // откатывается, если сервер отказал.
  const checkInMut = useMutation({
    mutationFn: ({ participantId, checkedIn }: { participantId: string; checkedIn: boolean }) =>
      checkedIn
        ? tournamentsApi.checkIn(id, participantId)
        : tournamentsApi.undoCheckIn(id, participantId),
    onMutate: async ({ participantId, checkedIn }) => {
      await qc.cancelQueries({ queryKey: key })
      const previous = qc.getQueryData<Tournament>(key)
      if (previous) {
        qc.setQueryData<Tournament>(key, {
          ...previous,
          participants: previous.participants.map(p =>
            p.participantId === participantId
              ? { ...p, checkedInAt: checkedIn ? (p.checkedInAt ?? new Date().toISOString()) : undefined }
              : p),
        })
      }
      return { previous }
    },
    onError: (err: unknown, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous)
      alert(apiErrorMessage(err, 'Не удалось отметить явку'))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })

  const setCheckedIn = (participantId: string, checkedIn: boolean) =>
    checkInMut.mutate({ participantId, checkedIn })

  return { remove, removePending: removeMut.isPending, setCheckedIn }
}
