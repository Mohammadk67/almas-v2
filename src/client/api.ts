export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {})
      },
      ...init
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'اتصال به سرور برقرار نشد. وضعیت اینترنت را بررسی کنید.');
  }

  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const code = typeof obj.error === 'string' ? obj.error : 'HTTP_ERROR';
    const message = typeof obj.message === 'string' ? obj.message : 'خطا در ارتباط با سرور.';
    throw new ApiError(res.status, code, message);
  }

  return data as T;
}