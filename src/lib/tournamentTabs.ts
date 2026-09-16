// Разделы карточки турнира: ключи, адреса и разбор адреса обратно в ключ.
//
// Лежит отдельно от компонента полосы вкладок (`components/TournamentTabs.tsx`)
// по требованию fast refresh: файл с компонентом не должен экспортировать ещё
// и функции. Практически это и удобнее — адрес раздела нужен страницам,
// которым сама полоса не нужна.
//
// Активный раздел живёт в адресе, а не в состоянии: страница переживает F5,
// открывается средним кликом в новой вкладке и кладётся в закладку. Табло и
// список встреч устроены так же.
export type TournamentTab = 'roster' | 'format' | 'bracket' | 'matches' | 'pistes'

/** Путь раздела. `matches` — существующая отдельная страница списка встреч. */
export function tournamentTabPath(tournamentId: string, tab: TournamentTab): string {
  return `/tournaments/${tournamentId}${tab === 'roster' ? '' : `/${tab}`}`
}

/** Раздел из адреса. Неизвестный хвост — это `roster`, а не пустой экран. */
export function tabFromPathname(pathname: string): TournamentTab {
  const tail = pathname.split('/').filter(Boolean).pop()
  switch (tail) {
    case 'format': return 'format'
    case 'bracket': return 'bracket'
    case 'matches': return 'matches'
    case 'pistes': return 'pistes'
    default: return 'roster'
  }
}
