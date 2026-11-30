const lockName = "lingdian-customer-refresh";

export async function withCustomerRefreshLock<T>(refresh: () => Promise<T>): Promise<T> {
  if (typeof window === "undefined") return refresh();
  if (window.navigator.locks) return window.navigator.locks.request(lockName, refresh);

  // IndexedDB permits only one version upgrade and waits for older connections
  // to close. Keep the winning connection open until the cookie has rotated.
  let version: number | undefined;
  for (;;) {
    const opened = await openLockDatabase(version);
    if (!opened) {
      version = undefined;
      continue;
    }
    const { db, upgraded } = opened;
    try {
      if (upgraded) return await refresh();
      version = db.version + 1;
    } finally {
      db.close();
    }
  }
}

function openLockDatabase(version?: number): Promise<{ db: IDBDatabase; upgraded: boolean } | undefined> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(lockName, version);
    let upgraded = false;
    request.onupgradeneeded = () => { upgraded = true; };
    request.onsuccess = () => resolve({ db: request.result, upgraded });
    request.onerror = () => {
      if (request.error?.name === "VersionError") resolve(undefined);
      else reject(request.error);
    };
  });
}
