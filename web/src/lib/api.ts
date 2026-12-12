import {
  RES_CODE,
  getResCodeMessage,
  isResponseEnvelope,
  type ResponseEnvelope,
} from '@lingdian/common'
import { authenticatedFetch } from '@/auth/api-client'
import { invalidateMerchantViewData } from './merchant-view-data'

export class MerchantRequestError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function parseErrorMessage(response: Response) {
  const fallbackMessage = getResCodeMessage(RES_CODE.BUSINESS_ERROR)

  try {
    const body = (await response.json()) as Partial<ResponseEnvelope<unknown>> & {
      message?: string | string[]
    }

    if (Array.isArray(body.message)) {
      return body.message.join('; ')
    }

    if (typeof body.message === 'string' && body.message.trim()) {
      return body.message
    }

    if (typeof body.msg === 'string' && body.msg.trim()) {
      return body.msg
    }
  } catch {
    return fallbackMessage
  }

  return fallbackMessage
}

export async function requestData<T>(input: RequestInfo | URL, init?: RequestInit) {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  try {
    return await fetchData<T>(input, init)
  } finally {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) invalidateMerchantViewData()
  }
}

/** Read-only operations, including a cart quote, leave list and inventory caches intact. */
export async function fetchData<T>(input: RequestInfo | URL, init?: RequestInit) {
  const response = await authenticatedFetch(input, init)

  if (!response.ok) {
    throw new MerchantRequestError(response.status, await parseErrorMessage(response))
  }

  const body = (await response.json()) as ResponseEnvelope<T> | T

  if (isResponseEnvelope<T>(body)) {
    if (body.code !== RES_CODE.SUCCESS) {
      throw new Error(body.msg || getResCodeMessage(body.code))
    }

    return body.data
  }

  return body as T
}
