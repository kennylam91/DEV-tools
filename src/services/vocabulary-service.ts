import type {
  VocabularyActivityEvent,
  VocabularyEntry,
  VocabularyProgressSummary,
  VocabularyTestResult,
  VocabularyWordProgress
} from '@/models/vocabulary'

const ENTRIES_KEY = 'dev-tools.vocabulary-entries'
const ACTIVITY_KEY = 'dev-tools.vocabulary-activity'
const TEST_RESULTS_KEY = 'dev-tools.vocabulary-test-results'

export interface VocabularyService {
  getEntries: () => VocabularyEntry[]
  saveEntry: (entry: VocabularyEntry) => void
  deleteEntry: (id: string) => void
  recordLearned: (entryId: string) => void
  recordPractice: (entryId: string, known: boolean) => void
  saveTestResult: (result: VocabularyTestResult) => void
  getTestResults: () => VocabularyTestResult[]
  getProgress: () => VocabularyProgressSummary
}

class VocabularyServiceByLocalStorage implements VocabularyService {
  getEntries(): VocabularyEntry[] {
    return this.read<VocabularyEntry>(ENTRIES_KEY)
  }

  saveEntry(entry: VocabularyEntry): void {
    const entries = this.getEntries()
    const index = entries.findIndex((item) => item.id === entry.id)
    if (index < 0) entries.unshift(entry)
    else entries[index] = entry
    this.write(ENTRIES_KEY, entries)
  }

  deleteEntry(id: string): void {
    this.write(
      ENTRIES_KEY,
      this.getEntries().filter((entry) => entry.id !== id)
    )
  }

  recordLearned(entryId: string): void {
    this.recordActivity({ entryId, type: 'learned' })
  }

  recordPractice(entryId: string, known: boolean): void {
    this.recordActivity({ entryId, type: 'practice', known })
  }

  saveTestResult(result: VocabularyTestResult): void {
    const results = this.getTestResults()
    results.unshift(result)
    this.write(TEST_RESULTS_KEY, results)
  }

  getTestResults(): VocabularyTestResult[] {
    return this.read<VocabularyTestResult>(TEST_RESULTS_KEY).sort((a, b) =>
      b.completedAt.localeCompare(a.completedAt)
    )
  }

  getProgress(): VocabularyProgressSummary {
    const entries = this.getEntries()
    const entryProgress = new Map<string, VocabularyWordProgress>(
      entries.map((entry) => [
        entry.id,
        {
          entryId: entry.id,
          learnedCount: 0,
          practiceAttempts: 0,
          practiceKnown: 0,
          testAttempts: 0,
          testCorrect: 0
        }
      ])
    )
    const activity = this.read<VocabularyActivityEvent>(ACTIVITY_KEY)

    for (const event of activity) {
      const progress = entryProgress.get(event.entryId)
      if (!progress) continue
      if (event.type === 'learned') progress.learnedCount += 1
      if (event.type === 'practice') {
        progress.practiceAttempts += 1
        if (event.known) progress.practiceKnown += 1
      }
    }

    const testResults = this.getTestResults()
    for (const result of testResults) {
      for (const answer of result.answers) {
        const progress = entryProgress.get(answer.entryId)
        if (!progress) continue
        progress.testAttempts += 1
        if (answer.wasCorrect) progress.testCorrect += 1
      }
    }

    return {
      learningEvents: activity.filter((event) => event.type === 'learned').length,
      practiceAttempts: activity.filter((event) => event.type === 'practice').length,
      practiceKnown: activity.filter((event) => event.type === 'practice' && event.known).length,
      testsTaken: testResults.length,
      testQuestions: testResults.reduce((total, result) => total + result.total, 0),
      testCorrect: testResults.reduce((total, result) => total + result.correct, 0),
      words: [...entryProgress.values()]
    }
  }

  private recordActivity(event: Omit<VocabularyActivityEvent, 'id' | 'completedAt'>): void {
    const activity = this.read<VocabularyActivityEvent>(ACTIVITY_KEY)
    activity.push({
      ...event,
      id: this.makeId(),
      completedAt: new Date().toISOString()
    })
    this.write(ACTIVITY_KEY, activity)
  }

  private read<T>(key: string): T[] {
    const value = localStorage.getItem(key)
    if (!value) return []
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) {
      throw new Error(`Saved vocabulary data for "${key}" is invalid.`)
    }
    return parsed as T[]
  }

  private write<T>(key: string, value: T): void {
    localStorage.setItem(key, JSON.stringify(value))
  }

  private makeId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

let service: VocabularyService | null = null

export const getVocabularyService = (): VocabularyService => {
  if (!service) service = new VocabularyServiceByLocalStorage()
  return service
}
