import type { Question, QuizCategory } from './types'

export interface QuestionsInput {
  category: string
  count?: number
  excludeIds?: string[]
  room?: string
}

export interface QuestionsResult {
  questions: Question[]
  remaining: number
}

export class QuizApiError extends Error {
  code: string
  categories: string[]

  constructor(code: string, message: string, categories: string[] = []) {
    super(message)
    this.name = 'QuizApiError'
    this.code = code
    this.categories = categories
  }
}

interface ErrorPayload {
  error?: {
    code?: string
    message?: string
    categories?: string[]
  }
}

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T
  } catch {
    return null
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    throw new QuizApiError('NETWORK_ERROR', error instanceof Error ? error.message : '网络请求失败')
  }
  const body = await readJson<T & ErrorPayload>(response)
  if (!response.ok) {
    const info = body?.error
    throw new QuizApiError(
      info?.code ?? `HTTP_${response.status}`,
      info?.message ?? `题库请求失败（${response.status}）`,
      info?.categories ?? [],
    )
  }
  if (!body) throw new QuizApiError('BAD_RESPONSE', '题库返回格式异常')
  return body
}

export async function fetchCategories(signal?: AbortSignal): Promise<QuizCategory[]> {
  const body = await request<{ categories: QuizCategory[] }>('/api/quiz/categories', {
    signal,
    headers: { accept: 'application/json' },
  })
  return body.categories ?? []
}

export async function fetchQuestions(
  input: QuestionsInput,
  signal?: AbortSignal,
): Promise<QuestionsResult> {
  const body = await request<QuestionsResult>('/api/quiz/questions', {
    method: 'POST',
    signal,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      category: input.category,
      count: input.count ?? 10,
      excludeIds: input.excludeIds ?? [],
      room: input.room ?? '',
    }),
  })
  return { questions: body.questions ?? [], remaining: body.remaining ?? 0 }
}
