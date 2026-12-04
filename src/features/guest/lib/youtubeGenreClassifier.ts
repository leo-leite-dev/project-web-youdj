export type MusicGenre = 'sertanejo' | 'rock' | 'pop'

const artistsByGenre: ReadonlyArray<readonly [MusicGenre, readonly string[]]> = [
  ['sertanejo', ['gusttavo lima', 'gusttavo lima oficial', 'zeze di camargo & luciano', 'zeze di camargo e luciano', 'zezeelucianovevo']],
  ['rock', ['queen', 'queen official', 'nirvana', 'ac dc', 'ac/dc', 'metallica', 'the beatles']],
  ['pop', ['taylor swift', 'michael jackson', 'madonna', 'lady gaga', 'beyonce']],
]

function normalizeArtist(artist: string): string {
  return artist
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()
    .replace(/\s*[-–—]\s*topic$/u, '')
    .replace(/\s+/g, ' ')
}

export function classifyYoutubeGenre(artist: string): MusicGenre | null {
  const normalizedArtist = normalizeArtist(artist)
  if (!normalizedArtist) return null

  for (const [genre, knownArtists] of artistsByGenre) {
    if (knownArtists.includes(normalizedArtist)) return genre
  }
  return null
}
