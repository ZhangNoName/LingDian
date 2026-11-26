export type ClientLogSource = 'MINIAPP' | 'MERCHANT_WEB' | 'ADMIN_WEB';
export type ClientLogEvent = {
  source: ClientLogSource;
  level: 'WARN' | 'ERROR';
  event: string;
  message: string;
  requestId?: string;
  details?: Record<string, unknown>;
};

export type ClientLogReporter = {
  report: (error: unknown, event?: string, details?: Record<string, unknown>) => void;
  reportHttpFailure: (response: Pick<Response, 'status' | 'headers'>) => void;
};

export function createClientLogReporter(
  source: ClientLogSource,
  send: (event: ClientLogEvent) => Promise<void> | void,
): ClientLogReporter {
  function report(error: unknown, event = 'CLIENT_ERROR', details: Record<string, unknown> = {}, requestId?: string) {
    void Promise.resolve()
      .then(() => send({
        source,
        level: 'ERROR',
        event,
        message: (error instanceof Error ? error.message : String(error)).slice(0, 512),
        ...(requestId ? { requestId } : {}),
        details: {
          ...details,
          ...(typeof location === 'undefined' ? {} : { path: location.pathname }),
        },
      }))
      .catch(() => undefined);
  }
  return {
    report,
    reportHttpFailure(response) {
      if (response.status < 500 || response.status >= 600) return;
      const header = response.headers?.get?.('X-Request-Id');
      const requestId = header && /^[A-Za-z0-9._:-]{1,64}$/.test(header) ? header : undefined;
      report(`接口返回 HTTP ${response.status}`, 'HTTP_5XX', { statusCode: response.status }, requestId);
    },
  };
}

export function installBrowserErrorReporter(reporter: Pick<ClientLogReporter, 'report'>): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const onError = (event: ErrorEvent) => reporter.report(event.error ?? event.message, 'WINDOW_ERROR');
  const onRejection = (event: PromiseRejectionEvent) => reporter.report(event.reason, 'UNHANDLED_REJECTION');
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
