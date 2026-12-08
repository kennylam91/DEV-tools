import axios from 'axios'
import type { DictionaryWord, VocabularyDefinition, VocabularyMeaning } from '@/models/vocabulary'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const parseMeanings = (value: unknown): VocabularyMeaning[] => {
  if (!Array.isArray(value)) return []

  return value.flatMap((meaning): VocabularyMeaning[] => {
    if (!isRecord(meaning) || !Array.isArray(meaning.definitions)) return []
    const definitions = meaning.definitions.flatMap((definition): VocabularyDefinition[] => {
      if (!isRecord(definition)) return []
      const text = optionalString(definition.definition)
      if (!text) return []
      return [
        {
          definition: text,
          example: optionalString(definition.example),
          synonyms: Array.isArray(definition.synonyms)
            ? definition.synonyms.filter(
                (synonym): synonym is string => typeof synonym === 'string'
              )
            : []
        }
      ]
    })

    if (!definitions.length) return []
    return [
      {
        partOfSpeech: optionalString(meaning.partOfSpeech) ?? 'Other',
        definitions
      }
    ]
  })
}

const parseDictionaryResponse = (value: unknown, searchedWord: string): DictionaryWord => {
  if (!Array.isArray(value)) {
    throw new Error('The dictionary returned an unexpected response. Please try again.')
  }

  const entries = value.filter(isRecord)
  const meanings = entries.flatMap((entry) => parseMeanings(entry.meanings))
  if (!meanings.length) {
    throw new Error(`No definitions were returned for "${searchedWord}".`)
  }

  const phonetics = entries.flatMap((entry) =>
    Array.isArray(entry.phonetics) ? entry.phonetics : []
  )
  const firstPhonetic = phonetics.find(isRecord)

  return {
    word: entries.map((entry) => optionalString(entry.word)).find(Boolean) ?? searchedWord,
    phonetic:
      entries.map((entry) => optionalString(entry.phonetic)).find(Boolean) ??
      (firstPhonetic ? optionalString(firstPhonetic.text) : undefined),
    meanings
  }
}

const getApiErrorMessage = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined
  return optionalString(value.message) ?? optionalString(value.title)
}

export const lookupDictionaryWord = async (input: string): Promise<DictionaryWord> => {
  const word = input.trim()
  if (!word) throw new Error('Enter an English word to look up.')

  try {
    const response = await axios.get<unknown>(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    )
    return parseDictionaryResponse(response.data, word)
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error
    if (error.response?.status === 404) {
      throw new Error(`No dictionary entry found for "${word}".`)
    }

    const apiMessage = getApiErrorMessage(error.response?.data)
    if (apiMessage) throw new Error(`Dictionary lookup failed: ${apiMessage}`)
    throw new Error(`Dictionary lookup failed: ${error.message}`)
  }
}
