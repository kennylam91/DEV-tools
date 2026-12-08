<script setup lang="ts">
import type {
  DictionaryWord,
  VocabularyEntry,
  VocabularyExplanation,
  VocabularyProgressSummary,
  VocabularyTestAnswer,
  VocabularyTestResult
} from '@/models/vocabulary'
import { lookupDictionaryWord } from '@/services/dictionary-service'
import { explainVocabularyWord } from '@/services/genai-service'
import { getVocabularyService } from '@/services/vocabulary-service'

type VocabularyMode = 'lookup' | 'learn' | 'practice' | 'test' | 'progress'

interface TestQuestion {
  entry: VocabularyEntry
  definition: string
  partOfSpeech: string
  options: VocabularyEntry[]
}

const vocabularyService = getVocabularyService()
const modeItems: Array<{ label: string; value: VocabularyMode }> = [
  { label: 'Look up', value: 'lookup' },
  { label: 'Learn', value: 'learn' },
  { label: 'Practice', value: 'practice' },
  { label: 'Test', value: 'test' },
  { label: 'Progress', value: 'progress' }
]

const activeMode = ref<VocabularyMode>('lookup')
const entries = ref<VocabularyEntry[]>([])
const progress = ref<VocabularyProgressSummary>({
  learningEvents: 0,
  practiceAttempts: 0,
  practiceKnown: 0,
  testsTaken: 0,
  testQuestions: 0,
  testCorrect: 0,
  words: []
})
const testResults = ref<VocabularyTestResult[]>([])
const storageError = ref('')
const searchText = ref('')
const isLookingUp = ref(false)
const lookupError = ref('')
const lookupMessage = ref('')
const lookupResult = ref<DictionaryWord | null>(null)
const lookupExplanation = ref<VocabularyExplanation | null>(null)
const isExplaining = ref(false)
const contextSentence = ref('')
const learningEntryId = ref('')
const practiceQueue = ref<string[]>([])
const practiceIndex = ref(0)
const practiceRevealed = ref(false)
const testQuestions = ref<TestQuestion[]>([])
const testIndex = ref(0)
const selectedTestWord = ref('')
const testSubmitted = ref(false)
const testAnswers = ref<VocabularyTestAnswer[]>([])
const completedTestResult = ref<VocabularyTestResult | null>(null)
const isTestComplete = ref(false)
const testMessage = ref('')

const isLookupAlreadySaved = computed(() =>
  entries.value.some(
    (entry) =>
      entry.word.toLowerCase() === lookupResult.value?.word.toLowerCase() &&
      (entry.contextSentence ?? '').trim().toLowerCase() ===
        contextSentence.value.trim().toLowerCase()
  )
)
const uniqueWordEntries = computed(() => [
  ...new Map(entries.value.map((entry) => [entry.word.toLowerCase(), entry])).values()
])
const learningEntry = computed(
  () =>
    entries.value.find((entry) => entry.id === learningEntryId.value) ?? entries.value[0] ?? null
)
const practiceEntry = computed(() => {
  const entryId = practiceQueue.value[practiceIndex.value]
  return entries.value.find((entry) => entry.id === entryId) ?? null
})
const currentTestQuestion = computed(() => testQuestions.value[testIndex.value] ?? null)
const testAccuracy = computed(() =>
  progress.value.testQuestions
    ? Math.round((progress.value.testCorrect / progress.value.testQuestions) * 100)
    : 0
)
const practiceRecall = computed(() =>
  progress.value.practiceAttempts
    ? Math.round((progress.value.practiceKnown / progress.value.practiceAttempts) * 100)
    : 0
)

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'An unexpected error occurred.'

const getSentenceValidationError = (word: string, sentence: string) => {
  if (!sentence.trim()) return 'Enter the sentence where you saw the word.'

  const escapedWord = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const wordPattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapedWord}($|[^\\p{L}\\p{N}])`, 'iu')
  return wordPattern.test(sentence)
    ? ''
    : `The sentence must include “${word.trim()}” as a whole word.`
}

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

const speakWord = (word: string) => {
  if (!canSpeak) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(word)
  utterance.lang = 'en-US'
  window.speechSynthesis.speak(utterance)
}

watch(searchText, () => {
  contextSentence.value = ''
  lookupResult.value = null
  lookupExplanation.value = null
  lookupError.value = ''
  lookupMessage.value = ''
})

watch(contextSentence, () => {
  if (!lookupResult.value) return
  lookupExplanation.value = null
  lookupError.value = ''
  lookupMessage.value = ''
})

const getSimpleMeaning = (entry: VocabularyEntry) =>
  entry.simpleMeaning || entry.meanings[0]?.definitions[0]?.definition || ''

const refreshSavedData = () => {
  try {
    entries.value = vocabularyService.getEntries()
    progress.value = vocabularyService.getProgress()
    testResults.value = vocabularyService.getTestResults()
    if (!entries.value.some((entry) => entry.id === learningEntryId.value)) {
      learningEntryId.value = entries.value[0]?.id ?? ''
    }
    storageError.value = ''
  } catch (error) {
    storageError.value = `Unable to read saved vocabulary: ${getErrorMessage(error)}`
  }
}

const lookupWord = async () => {
  if (isLookingUp.value) return
  const word = searchText.value.trim()
  if (!word) {
    lookupError.value = 'Enter an English word to look up.'
    return
  }
  const sentenceError = getSentenceValidationError(word, contextSentence.value)
  if (sentenceError) {
    lookupError.value = sentenceError
    return
  }

  isLookingUp.value = true
  lookupError.value = ''
  lookupMessage.value = ''
  lookupResult.value = null
  lookupExplanation.value = null
  try {
    lookupResult.value = await lookupDictionaryWord(word)
    await explainLookupResult()
  } catch (error) {
    lookupError.value = getErrorMessage(error)
  } finally {
    isLookingUp.value = false
  }
}

const explainLookupResult = async () => {
  if (!lookupResult.value) return
  const word = lookupResult.value.word
  const sentence = contextSentence.value.trim()
  const sentenceError = getSentenceValidationError(word, sentence)
  if (sentenceError) {
    lookupError.value = sentenceError
    return
  }

  isExplaining.value = true
  lookupError.value = ''
  try {
    const explanation = await explainVocabularyWord(
      word,
      sentence,
      lookupResult.value.meanings.map((meaning) => ({
        partOfSpeech: meaning.partOfSpeech,
        definitions: meaning.definitions.map(({ definition }) => ({ definition }))
      }))
    )
    if (lookupResult.value?.word === word && contextSentence.value.trim() === sentence) {
      lookupExplanation.value = explanation
    }
  } catch (error) {
    lookupError.value = getErrorMessage(error)
  } finally {
    isExplaining.value = false
  }
}

const saveLookupResult = () => {
  if (!lookupResult.value) return
  if (!lookupExplanation.value) {
    lookupMessage.value = 'Get an AI explanation before saving this word.'
    return
  }

  const entry: VocabularyEntry = {
    ...lookupResult.value,
    simpleMeaning: lookupExplanation.value.simpleMeaning,
    selectedPartOfSpeech: lookupExplanation.value.partOfSpeech,
    meanings: [
      {
        partOfSpeech: lookupExplanation.value.partOfSpeech,
        definitions: [{ definition: lookupExplanation.value.simpleMeaning, synonyms: [] }]
      }
    ],
    contextSentence: contextSentence.value.trim() || undefined,
    id: makeId(),
    createdAt: new Date().toISOString()
  }
  const existing = entries.value.find(
    (savedEntry) =>
      savedEntry.word.toLowerCase() === entry.word.toLowerCase() &&
      (savedEntry.contextSentence ?? '').trim().toLowerCase() ===
        (entry.contextSentence ?? '').trim().toLowerCase()
  )
  if (existing) {
    learningEntryId.value = existing.id
    lookupMessage.value = 'This word and meaning are already saved from that sentence.'
    return
  }

  try {
    vocabularyService.saveEntry(entry)
    learningEntryId.value = entry.id
    lookupMessage.value = `"${entry.word}" has been saved for learning.`
    refreshSavedData()
  } catch (error) {
    storageError.value = `Unable to save this word: ${getErrorMessage(error)}`
  }
}

const deleteEntry = (entry: VocabularyEntry) => {
  if (!window.confirm(`Remove "${entry.word}" from your vocabulary list?`)) return
  try {
    vocabularyService.deleteEntry(entry.id)
    refreshSavedData()
  } catch (error) {
    storageError.value = `Unable to remove this word: ${getErrorMessage(error)}`
  }
}

const markAsLearned = () => {
  if (!learningEntry.value) return
  try {
    vocabularyService.recordLearned(learningEntry.value.id)
    refreshSavedData()
  } catch (error) {
    storageError.value = `Unable to save learning activity: ${getErrorMessage(error)}`
  }
}

const shuffle = <T,>(items: T[]): T[] => {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]]
  }
  return shuffled
}

const startPractice = () => {
  if (!entries.value.length) return
  practiceQueue.value = shuffle(entries.value.map((entry) => entry.id))
  practiceIndex.value = 0
  practiceRevealed.value = false
}

const ratePracticeCard = (known: boolean) => {
  if (!practiceEntry.value) return
  try {
    vocabularyService.recordPractice(practiceEntry.value.id, known)
    refreshSavedData()
    practiceIndex.value += 1
    practiceRevealed.value = false
  } catch (error) {
    storageError.value = `Unable to save practice activity: ${getErrorMessage(error)}`
  }
}

const startTest = () => {
  testMessage.value = ''
  if (uniqueWordEntries.value.length < 2) {
    testMessage.value = 'Save at least two different words before starting a test.'
    return
  }

  const questions = shuffle(uniqueWordEntries.value).slice(
    0,
    Math.min(10, uniqueWordEntries.value.length)
  )
  testQuestions.value = questions.map((entry) => {
    const definition = getSimpleMeaning(entry)
    const distractors = shuffle(
      uniqueWordEntries.value.filter((candidate) => candidate.id !== entry.id)
    ).slice(0, 3)
    return {
      entry,
      definition,
      partOfSpeech: entry.selectedPartOfSpeech ?? entry.meanings[0]?.partOfSpeech ?? 'Word',
      options: shuffle([entry, ...distractors])
    }
  })
  testIndex.value = 0
  selectedTestWord.value = ''
  testSubmitted.value = false
  testAnswers.value = []
  completedTestResult.value = null
  isTestComplete.value = false
}

const submitTestAnswer = () => {
  if (!currentTestQuestion.value || !selectedTestWord.value || testSubmitted.value) return
  const wasCorrect = selectedTestWord.value === currentTestQuestion.value.entry.word
  testAnswers.value.push({
    entryId: currentTestQuestion.value.entry.id,
    word: currentTestQuestion.value.entry.word,
    wasCorrect
  })
  testSubmitted.value = true
}

const continueTest = () => {
  if (!testSubmitted.value) return
  if (testIndex.value < testQuestions.value.length - 1) {
    testIndex.value += 1
    selectedTestWord.value = ''
    testSubmitted.value = false
    return
  }

  const result: VocabularyTestResult = {
    id: makeId(),
    completedAt: new Date().toISOString(),
    total: testAnswers.value.length,
    correct: testAnswers.value.filter((answer) => answer.wasCorrect).length,
    answers: [...testAnswers.value]
  }
  completedTestResult.value = result
  isTestComplete.value = true
  try {
    vocabularyService.saveTestResult(result)
    refreshSavedData()
  } catch (error) {
    storageError.value = `Test finished, but its result could not be saved: ${getErrorMessage(error)}`
  }
}

onMounted(refreshSavedData)
</script>

<template>
  <div class="vocabulary-page">
    <header class="page-header">
      <div>
        <h1 class="page-title">English Vocabulary</h1>
        <p class="text-600 mb-0">
          Look up new words, save them, and build recall through practice.
        </p>
      </div>
      <div class="saved-count">
        {{ entries.length }} saved {{ entries.length === 1 ? 'word' : 'words' }}
      </div>
    </header>

    <Message v-if="storageError" severity="error" :closable="false" class="mb-3">
      {{ storageError }}
    </Message>

    <nav class="mode-tabs" aria-label="Vocabulary modes">
      <Button
        v-for="item in modeItems"
        :key="item.value"
        :label="item.label"
        :severity="activeMode === item.value ? undefined : 'secondary'"
        :outlined="activeMode !== item.value"
        @click="activeMode = item.value"
      />
    </nav>

    <section v-if="activeMode === 'lookup'" class="mode-panel">
      <Card>
        <template #title>Look up a new word</template>
        <template #content>
          <form class="lookup-form" @submit.prevent="lookupWord">
            <InputText
              v-model="searchText"
              class="lookup-word-input"
              placeholder="Type an English word"
              autocomplete="off"
              aria-label="English word"
              :disabled="isLookingUp"
            />
            <Button
              type="submit"
              label="Look up & explain"
              icon="pi pi-search"
              :loading="isLookingUp"
            />
          </form>
          <label for="context-sentence" class="field-label mt-3"> Where did you see it? </label>
          <Textarea
            id="context-sentence"
            v-model="contextSentence"
            class="w-full"
            rows="2"
            auto-resize
            placeholder="Paste or type the sentence where you encountered the word"
            :disabled="isLookingUp || isExplaining"
          />
          <p class="text-sm text-600 mb-0 mt-1">
            AI will explain the meaning in simplified English. Dictionary meanings help guide its
            answer.
          </p>
          <p class="text-xs text-500 mb-0 mt-1">
            The sentence must contain the word as a complete word.
          </p>
          <p class="text-xs text-500 mb-0 mt-1">
            Your word and sentence are sent to the configured AI service to create the explanation.
          </p>
          <Message v-if="lookupError" severity="error" :closable="false" class="mt-3">
            {{ lookupError }}
          </Message>
          <Message v-if="lookupMessage" severity="success" :closable="false" class="mt-3">
            {{ lookupMessage }}
          </Message>
        </template>
      </Card>

      <Card v-if="lookupResult" class="mt-3">
        <template #title>
          <div class="word-heading">
            <div>
              <h2 class="word-title">{{ lookupResult.word }}</h2>
              <span v-if="lookupResult.phonetic" class="text-600">{{ lookupResult.phonetic }}</span>
            </div>
            <Button
              v-if="canSpeak"
              label="Listen"
              icon="pi pi-volume-up"
              severity="secondary"
              outlined
              @click="speakWord(lookupResult.word)"
            />
          </div>
        </template>
        <template #content>
          <div v-if="lookupExplanation" class="explanation-card">
            <div v-if="contextSentence.trim()" class="context-sentence">
              <span class="context-label">Your sentence</span>
              <p class="mb-0">“{{ contextSentence.trim() }}”</p>
            </div>
            <span class="context-label explanation-label">In simple English</span>
            <span class="choice-part-of-speech">{{ lookupExplanation.partOfSpeech }}</span>
            <p class="simple-meaning">{{ lookupExplanation.simpleMeaning }}</p>
            <p class="text-sm text-600 mb-0">
              Check that this explanation matches how the word is used in your sentence.
            </p>
            <Button
              :label="isLookupAlreadySaved ? 'Already saved' : 'Save word'"
              :icon="isLookupAlreadySaved ? 'pi pi-check' : 'pi pi-bookmark'"
              :disabled="isLookupAlreadySaved"
              class="mt-3"
              @click="saveLookupResult"
            />
          </div>
          <div v-else class="explanation-pending">
            <p class="text-600">
              {{
                isExplaining
                  ? 'Writing a simple explanation…'
                  : 'An explanation is not available yet.'
              }}
            </p>
            <Button
              v-if="!isExplaining"
              label="Try explanation again"
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              @click="explainLookupResult"
            />
          </div>
        </template>
      </Card>

      <Card class="mt-3">
        <template #title>My saved words</template>
        <template #content>
          <p v-if="!entries.length" class="text-600 mb-0">
            Your list is empty. Look up a word above and save it to get started.
          </p>
          <div v-else class="saved-word-list">
            <div v-for="entry in entries" :key="entry.id" class="saved-word-row">
              <div>
                <strong>{{ entry.word }}</strong>
                <span v-if="entry.phonetic" class="text-600 ml-2">{{ entry.phonetic }}</span>
                <p class="saved-word-definition mb-0">{{ getSimpleMeaning(entry) }}</p>
                <p v-if="entry.contextSentence" class="saved-word-context mb-0">
                  “{{ entry.contextSentence }}”
                </p>
              </div>
              <Button
                label="Remove"
                severity="secondary"
                text
                aria-label="Remove saved word"
                @click="deleteEntry(entry)"
              />
            </div>
          </div>
        </template>
      </Card>
    </section>

    <section v-else-if="activeMode === 'learn'" class="mode-panel">
      <Card>
        <template #title>Learning mode</template>
        <template #content>
          <p v-if="!entries.length" class="text-600">Look up and save words before learning.</p>
          <template v-else>
            <label for="learning-word" class="field-label">Choose a saved word</label>
            <select id="learning-word" v-model="learningEntryId" class="word-select">
              <option v-for="entry in entries" :key="entry.id" :value="entry.id">
                {{ entry.word }} — {{ entry.contextSentence || getSimpleMeaning(entry) }}
              </option>
            </select>
            <article v-if="learningEntry" class="entry-card mt-3">
              <div class="word-heading">
                <div>
                  <h2 class="word-title">{{ learningEntry.word }}</h2>
                  <span v-if="learningEntry.phonetic" class="text-600">{{
                    learningEntry.phonetic
                  }}</span>
                </div>
                <Button
                  v-if="canSpeak"
                  label="Listen"
                  icon="pi pi-volume-up"
                  severity="secondary"
                  outlined
                  @click="speakWord(learningEntry.word)"
                />
              </div>
              <div class="entry-layout mt-3">
                <div
                  class="visual-placeholder"
                  role="img"
                  aria-label="Vocabulary image support is planned"
                >
                  <i class="pi pi-image" aria-hidden="true"></i>
                  <span>Visual memory image</span>
                  <small>Image support is not included in this version.</small>
                </div>
                <div class="meanings">
                  <div v-if="learningEntry.contextSentence" class="context-sentence mb-3">
                    <span class="context-label">In your sentence</span>
                    <p class="mb-0">“{{ learningEntry.contextSentence }}”</p>
                  </div>
                  <h3 class="part-of-speech">
                    {{
                      learningEntry.selectedPartOfSpeech || learningEntry.meanings[0]?.partOfSpeech
                    }}
                  </h3>
                  <p class="simple-meaning">{{ getSimpleMeaning(learningEntry) }}</p>
                </div>
              </div>
              <Button
                label="Mark as reviewed"
                icon="pi pi-check"
                class="mt-3"
                @click="markAsLearned"
              />
            </article>
          </template>
        </template>
      </Card>
    </section>

    <section v-else-if="activeMode === 'practice'" class="mode-panel">
      <Card>
        <template #title>Flashcard practice</template>
        <template #content>
          <p class="text-600">
            Think of the meaning, reveal the answer, then rate how well you remembered it.
          </p>
          <Button
            v-if="!practiceQueue.length || practiceIndex >= practiceQueue.length"
            label="Start practice"
            icon="pi pi-play"
            :disabled="!entries.length"
            @click="startPractice"
          />
          <p v-if="!entries.length" class="text-600 mt-3">
            Save words before starting a practice session.
          </p>
          <div
            v-else-if="practiceIndex >= practiceQueue.length && practiceQueue.length"
            class="session-finished"
          >
            <i class="pi pi-check-circle" aria-hidden="true"></i>
            <strong>Session complete</strong>
            <span
              >You've reviewed {{ practiceQueue.length }}
              {{ practiceQueue.length === 1 ? 'word' : 'words' }}.</span
            >
          </div>
          <article v-else-if="practiceEntry" class="flashcard mt-3">
            <span class="text-sm text-600">
              Card {{ practiceIndex + 1 }} of {{ practiceQueue.length }}
            </span>
            <h2 v-if="practiceEntry.contextSentence" class="definition-prompt">
              What does “{{ practiceEntry.word }}” mean in this sentence?
            </h2>
            <h2 v-else class="flashcard-word">{{ practiceEntry.word }}</h2>
            <p v-if="practiceEntry.phonetic" class="text-600">{{ practiceEntry.phonetic }}</p>
            <p v-if="practiceEntry.contextSentence" class="context-sentence">
              “{{ practiceEntry.contextSentence }}”
            </p>
            <Button
              v-if="!practiceRevealed"
              label="Show meaning"
              icon="pi pi-eye"
              @click="practiceRevealed = true"
            />
            <div v-else class="flashcard-answer">
              <p class="part-of-speech">
                {{ practiceEntry.selectedPartOfSpeech || practiceEntry.meanings[0]?.partOfSpeech }}
              </p>
              <p class="simple-meaning">{{ getSimpleMeaning(practiceEntry) }}</p>
              <div class="rating-actions">
                <Button
                  label="Need more practice"
                  severity="secondary"
                  @click="ratePracticeCard(false)"
                />
                <Button label="Got it" icon="pi pi-check" @click="ratePracticeCard(true)" />
              </div>
            </div>
          </article>
        </template>
      </Card>
    </section>

    <section v-else-if="activeMode === 'test'" class="mode-panel">
      <Card>
        <template #title>Vocabulary test</template>
        <template #content>
          <p class="text-600">
            Choose the word that matches each definition. Your score is saved when you finish.
          </p>
          <Message v-if="testMessage" severity="warn" :closable="false">{{ testMessage }}</Message>
          <Button
            v-if="!testQuestions.length || isTestComplete"
            label="Start a test"
            icon="pi pi-play"
            :disabled="uniqueWordEntries.length < 2"
            @click="startTest"
          />
          <p v-if="uniqueWordEntries.length < 2" class="text-600 mt-3">
            Save at least two different words to create a test with answer choices.
          </p>
          <div v-else-if="isTestComplete && completedTestResult" class="test-result">
            <i class="pi pi-verified" aria-hidden="true"></i>
            <h2>Test complete</h2>
            <p>
              You scored {{ completedTestResult.correct }} out of {{ completedTestResult.total }}.
            </p>
            <Button label="Try another test" icon="pi pi-refresh" @click="startTest" />
          </div>
          <article v-else-if="currentTestQuestion" class="test-question">
            <div class="flex justify-content-between text-sm text-600">
              <span>Question {{ testIndex + 1 }} of {{ testQuestions.length }}</span>
              <span
                >{{ testAnswers.filter((answer) => answer.wasCorrect).length }} correct so far</span
              >
            </div>
            <p class="text-sm text-600 mt-3 mb-1">{{ currentTestQuestion.partOfSpeech }}</p>
            <h2 class="definition-prompt">{{ currentTestQuestion.definition }}</h2>
            <div class="test-options">
              <button
                v-for="option in currentTestQuestion.options"
                :key="option.id"
                type="button"
                class="test-option"
                :class="{
                  selected: selectedTestWord === option.word,
                  correct: testSubmitted && option.word === currentTestQuestion.entry.word,
                  incorrect:
                    testSubmitted &&
                    selectedTestWord === option.word &&
                    option.word !== currentTestQuestion.entry.word
                }"
                :disabled="testSubmitted"
                @click="selectedTestWord = option.word"
              >
                {{ option.word }}
              </button>
            </div>
            <Message
              v-if="testSubmitted"
              :severity="selectedTestWord === currentTestQuestion.entry.word ? 'success' : 'error'"
              :closable="false"
            >
              {{
                selectedTestWord === currentTestQuestion.entry.word
                  ? 'Correct!'
                  : `The correct answer is ${currentTestQuestion.entry.word}.`
              }}
            </Message>
            <Button
              v-if="!testSubmitted"
              label="Submit answer"
              icon="pi pi-check"
              :disabled="!selectedTestWord"
              class="mt-3"
              @click="submitTestAnswer"
            />
            <Button
              v-else
              :label="testIndex === testQuestions.length - 1 ? 'Finish test' : 'Next question'"
              icon="pi pi-arrow-right"
              icon-pos="right"
              class="mt-3"
              @click="continueTest"
            />
          </article>
        </template>
      </Card>
    </section>

    <section v-else class="mode-panel">
      <Card>
        <template #title>Learning progress</template>
        <template #content>
          <div class="stats-grid">
            <div class="stat-card">
              <span>Saved words</span>
              <strong>{{ entries.length }}</strong>
            </div>
            <div class="stat-card">
              <span>Words reviewed</span>
              <strong>{{ progress.learningEvents }}</strong>
            </div>
            <div class="stat-card">
              <span>Practice recall</span>
              <strong>{{ practiceRecall }}%</strong>
              <small
                >{{ progress.practiceKnown }} of {{ progress.practiceAttempts }} self-ratings
                remembered</small
              >
            </div>
            <div class="stat-card">
              <span>Test accuracy</span>
              <strong>{{ testAccuracy }}%</strong>
              <small
                >{{ progress.testCorrect }} of {{ progress.testQuestions }} answers correct</small
              >
            </div>
          </div>
          <div class="progress-sections">
            <div>
              <h2 class="section-heading">By word</h2>
              <p v-if="!entries.length" class="text-600">
                Save words to start tracking your progress.
              </p>
              <div v-else class="progress-list">
                <div v-for="entry in entries" :key="entry.id" class="progress-row">
                  <strong>{{ entry.word }}</strong>
                  <span
                    >Reviewed
                    {{
                      progress.words.find((item) => item.entryId === entry.id)?.learnedCount ?? 0
                    }}</span
                  >
                  <span>
                    Practice
                    {{
                      progress.words.find((item) => item.entryId === entry.id)?.practiceKnown ?? 0
                    }}/{{
                      progress.words.find((item) => item.entryId === entry.id)?.practiceAttempts ??
                      0
                    }}
                  </span>
                  <span>
                    Test
                    {{
                      progress.words.find((item) => item.entryId === entry.id)?.testCorrect ?? 0
                    }}/{{
                      progress.words.find((item) => item.entryId === entry.id)?.testAttempts ?? 0
                    }}
                  </span>
                </div>
              </div>
            </div>
            <div>
              <h2 class="section-heading">Recent tests</h2>
              <p v-if="!testResults.length" class="text-600">Completed tests will appear here.</p>
              <div v-else class="progress-list">
                <div
                  v-for="result in testResults.slice(0, 5)"
                  :key="result.id"
                  class="progress-row"
                >
                  <strong>{{ result.correct }} / {{ result.total }}</strong>
                  <span>{{ new Date(result.completedAt).toLocaleString() }}</span>
                </div>
              </div>
            </div>
          </div>
        </template>
      </Card>
    </section>
  </div>
</template>

<style scoped>
.vocabulary-page {
  max-width: 70rem;
  margin: 0 auto;
}

.page-header,
.word-heading,
.saved-word-row,
.progress-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.page-header {
  margin-bottom: 1.25rem;
}

.saved-count {
  color: #4b5563;
  white-space: nowrap;
}

.mode-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.mode-panel {
  min-width: 0;
}

.lookup-form {
  display: flex;
  gap: 0.75rem;
}

.lookup-word-input {
  flex: 1;
}

.context-sentence {
  padding: 0.9rem 1rem;
  border-left: 3px solid #818cf8;
  border-radius: 0.35rem;
  background: #f5f7ff;
  color: #334155;
  line-height: 1.5;
}

.context-label {
  display: block;
  margin-bottom: 0.3rem;
  color: #6366f1;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.explanation-card {
  padding: 1rem;
  border: 1px solid #c7d2fe;
  border-radius: 0.65rem;
  background: #fafaff;
}

.explanation-label {
  margin-top: 1rem;
}

.simple-meaning {
  margin: 0.4rem 0 0.75rem;
  color: #1e293b;
  font-size: 1.1rem;
  line-height: 1.55;
}

.explanation-pending {
  padding: 1rem 0;
}

.choice-part-of-speech {
  color: #6366f1;
  font-size: 0.8rem;
  font-style: italic;
}

.word-title,
.flashcard-word {
  margin: 0;
  font-size: 1.75rem;
}

.entry-layout {
  display: grid;
  grid-template-columns: minmax(12rem, 0.8fr) minmax(0, 2fr);
  gap: 1.25rem;
}

.visual-placeholder {
  min-height: 12rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1rem;
  border: 1px dashed #a5b4fc;
  border-radius: 0.75rem;
  background: linear-gradient(145deg, #eef2ff, #f8fafc);
  color: #4338ca;
  text-align: center;
}

.visual-placeholder i {
  font-size: 2rem;
}

.visual-placeholder small {
  color: #64748b;
}

.part-of-speech {
  margin: 0 0 0.4rem;
  color: #4338ca;
  font-size: 1rem;
  font-style: italic;
}

.definition-list {
  padding-left: 1.25rem;
}

.definition-list li {
  padding-left: 0.25rem;
  margin-bottom: 0.8rem;
}

.example-sentence {
  color: #4b5563;
  font-style: italic;
  margin: 0.25rem 0;
}

.saved-word-list,
.progress-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.saved-word-row,
.progress-row {
  padding: 0.75rem;
  border: 1px solid #e5e7eb;
  border-radius: 0.5rem;
}

.saved-word-row > div {
  min-width: 0;
}

.saved-word-definition {
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.saved-word-context {
  overflow: hidden;
  color: #64748b;
  font-size: 0.85rem;
  font-style: italic;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.field-label {
  display: block;
  margin-bottom: 0.4rem;
  font-weight: 600;
}

.word-select {
  width: min(100%, 28rem);
  padding: 0.65rem;
  border: 1px solid #cbd5e1;
  border-radius: 0.4rem;
  background-color: white;
  color: #1f2937;
}

.entry-card {
  padding: 1.25rem;
  border: 1px solid #e5e7eb;
  border-radius: 0.75rem;
  background: white;
}

.flashcard,
.test-question,
.test-result,
.session-finished {
  max-width: 42rem;
  margin: 1.25rem auto 0;
  padding: 1.5rem;
  border: 1px solid #e5e7eb;
  border-radius: 0.75rem;
  background: #fff;
}

.flashcard {
  text-align: center;
}

.flashcard-word {
  margin-top: 1rem;
  font-size: 2.25rem;
}

.flashcard-answer {
  margin-top: 1.5rem;
  text-align: left;
}

.rating-actions {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.25rem;
}

.session-finished,
.test-result {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  text-align: center;
}

.session-finished i,
.test-result i {
  color: #16a34a;
  font-size: 2rem;
}

.definition-prompt {
  font-size: 1.25rem;
  font-weight: 500;
}

.test-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 1.25rem 0;
}

.test-option {
  padding: 0.9rem;
  border: 1px solid #cbd5e1;
  border-radius: 0.5rem;
  background: #fff;
  color: #1f2937;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.test-option:hover:not(:disabled),
.test-option.selected {
  border-color: #6366f1;
  background: #eef2ff;
}

.test-option.correct {
  border-color: #16a34a;
  background: #f0fdf4;
}

.test-option.incorrect {
  border-color: #dc2626;
  background: #fef2f2;
}

.test-option:disabled {
  cursor: default;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 1rem;
  border-radius: 0.6rem;
  background: #f8fafc;
  color: #475569;
}

.stat-card strong {
  color: #1e293b;
  font-size: 1.6rem;
}

.stat-card small {
  font-size: 0.75rem;
}

.progress-sections {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.5rem;
  margin-top: 1.5rem;
}

.section-heading {
  font-size: 1.1rem;
}

.progress-row {
  justify-content: flex-start;
  flex-wrap: wrap;
}

.progress-row > :first-child {
  min-width: 7rem;
}

.progress-row span {
  color: #64748b;
  font-size: 0.875rem;
}

@media (max-width: 800px) {
  .entry-layout,
  .progress-sections {
    grid-template-columns: 1fr;
  }

  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .page-header,
  .lookup-form {
    align-items: stretch;
    flex-direction: column;
  }

  .test-options {
    grid-template-columns: 1fr;
  }
}
</style>
