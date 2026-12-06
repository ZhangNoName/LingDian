export const PREVIEW_DATABASE_NAME = 'lingdian_cf_preview';
const previewPort = '43306';

export function isLocalPreviewConnection(databaseUrl: string): boolean {
  return isPreviewConnection(databaseUrl, previewPort);
}

export function isNativePreviewConnection(databaseUrl: string): boolean {
  return isPreviewConnection(databaseUrl, '3306');
}

function isPreviewConnection(databaseUrl: string, expectedPort: string): boolean {
  const url = URL.parse(databaseUrl);
  return url?.protocol === 'mysql:' && url.hostname === '127.0.0.1' &&
    (url.port || '3306') === expectedPort && url.pathname === '/' + PREVIEW_DATABASE_NAME;
}

/** Protect both the shared schema and the local port reserved for its SSH tunnel. */
export function targetsPreviewDatabase(databaseUrl: string): boolean {
  const url = URL.parse(databaseUrl);
  if (!url || url.protocol !== 'mysql:') throw new Error('A valid MySQL DATABASE_URL is required.');
  let name: string;
  try {
    name = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error('DATABASE_URL contains an invalid database name.');
  }
  return name.toLowerCase() === PREVIEW_DATABASE_NAME ||
    (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname.toLowerCase()) && url.port === previewPort);
}
