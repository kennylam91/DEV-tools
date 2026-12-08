export interface VocabularyDefinition {
  definition: string
  example?: string
  synonyms: string[]
}

export interface VocabularyMeaning {
  partOfSpeech: string
  definitions: VocabularyDefinition[]
}

export interface DictionaryWord {
  word: string
  phonetic?: string
  meanings: VocabularyMeaning[]
}

export interface VocabularyExplanation {
  simpleMeaning: string
  partOfSpeech: string
}

export interface VocabularyEntry extends DictionaryWord {
  id: string
  createdAt: string
  contextSentence?: string
  simpleMeaning?: string
  selectedPartOfSpeech?: string
}

export interface VocabularyActivityEvent {
  id: string
  entryId: string
  type: 'learned' | 'practice'
  completedAt: string
  known?: boolean
}

export interface VocabularyTestAnswer {
  entryId: string
  word: string
  wasCorrect: boolean
}

export interface VocabularyTestResult {
  id: string
  completedAt: string
  total: number
  correct: number
  answers: VocabularyTestAnswer[]
}

export interface VocabularyWordProgress {
  entryId: string
  learnedCount: number
  practiceAttempts: number
  practiceKnown: number
  testAttempts: number
  testCorrect: number
}

export interface VocabularyProgressSummary {
  learningEvents: number
  practiceAttempts: number
  practiceKnown: number
  testsTaken: number
  testQuestions: number
  testCorrect: number
  words: VocabularyWordProgress[]
}
