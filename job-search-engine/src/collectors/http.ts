/** 匿名 HTTP 采集的共享错误类型；对外只暴露稳定原因码。 */
export class CollectorHttpError extends Error {
  constructor(
    public readonly reason: string,
    public readonly status: number | null = null,
  ) {
    super(reason);
    this.name = 'CollectorHttpError';
  }
}

export function collectorErrorReason(error: unknown): string {
  if (error instanceof CollectorHttpError) return error.reason;
  if (error instanceof Error && error.name === 'TimeoutError') return 'request_timeout';
  return 'collector_internal_error';
}
