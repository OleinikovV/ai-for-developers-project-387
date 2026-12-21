import type { ApiError } from './generated';

/** Ошибка API: статус ответа и тело в формате ApiError из контракта. */
export class ApiFailure extends Error {
  readonly status: number;
  readonly body: ApiError | undefined;

  constructor(status: number, body: ApiError | undefined) {
    super(body?.message ?? 'Сервер недоступен. Попробуйте ещё раз.');
    this.status = status;
    this.body = body;
  }

  /** Сообщения по полям формы. */
  fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.body?.violations ?? []).map((v) => [v.field, v.message]));
  }
}

type Result<T> = { data?: T; error?: unknown; response?: Response };

/** Возвращает данные ответа SDK или бросает ApiFailure. */
export async function call<T>(request: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await request;
  if (!response?.ok) {
    const body = typeof error === 'object' && error !== null && 'message' in error ? (error as ApiError) : undefined;
    throw new ApiFailure(response?.status ?? 0, body);
  }
  return data as T;
}

export function asFailure(error: unknown): ApiFailure {
  return error instanceof ApiFailure ? error : new ApiFailure(0, undefined);
}
