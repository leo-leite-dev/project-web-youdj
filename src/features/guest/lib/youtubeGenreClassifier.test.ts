import { describe, expect, it } from 'vitest'
import { classifyYoutubeGenre } from './youtubeGenreClassifier'

describe('classifyYoutubeGenre', () => {
  it.each([
    ['Gusttavo Lima', 'sertanejo'],
    ['Gusttavo Lima Oficial', 'sertanejo'],
    ['Zezé Di Camargo & Luciano', 'sertanejo'],
    ['ZezeeLucianoVEVO', 'sertanejo'],
    ['Queen', 'rock'],
    ['Queen Official', 'rock'],
    ['Nirvana - Topic', 'rock'],
    ['Taylor Swift', 'pop'],
    ['Michael Jackson', 'pop'],
  ])('classifies the known artist %s as %s', (artist, genre) => {
    expect(classifyYoutubeGenre(artist)).toBe(genre)
  })

  it.each([
    'Sertanejo Hits',
    'Rock Brasil',
    'Pop Music',
    'Canal de músicas variadas',
    '',
  ])('leaves ambiguous or unknown channel %s unclassified', (artist) => {
    expect(classifyYoutubeGenre(artist)).toBeNull()
  })
})
