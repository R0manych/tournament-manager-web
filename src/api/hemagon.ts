import { api } from './client'
import type { HemagonRoster, HemagonTournament, ImportParticipantsRequest, ImportResult } from './types'

// В Hemagon ходит только бэкенд (АР-18): здесь — его прокси и импорт, не чужой API.
export const hemagonApi = {
  tournament: (slug: string, signal?: AbortSignal) =>
    api.get<HemagonTournament>(`/integrations/hemagon/tournaments/${encodeURIComponent(slug)}`, signal),
  // `tournamentId` нужен серверу для подсказок сопоставления с бойцами базы.
  roster: (slug: string, nomination: string, tournamentId: string, signal?: AbortSignal) =>
    api.get<HemagonRoster>(
      `/integrations/hemagon/tournaments/${encodeURIComponent(slug)}` +
      `/nominations/${encodeURIComponent(nomination)}/roster?tournamentId=${tournamentId}`,
      signal,
    ),
  import: (tournamentId: string, req: ImportParticipantsRequest) =>
    api.post<ImportResult>(`/tournaments/${tournamentId}/participants/import`, req),
}
