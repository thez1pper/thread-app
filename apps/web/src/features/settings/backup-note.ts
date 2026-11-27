// The last JSON backup is noted per device (the file lands on the device). Nothing about it is sent to the server.
const KEY = "thread:lastJsonExportAt";
const DAY = 86_400_000;

export function readLastExport(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function writeLastExport(at: string): void {
  try {
    localStorage.setItem(KEY, at);
  } catch {
    /* private mode: the note simply stays empty */
  }
}

/**
 * A backup is "due" on this device once the workspace is at least two weeks old and this device has not
 * downloaded a backup for 30 days (or ever). A passive reminder, never a blocker.
 */
export function backupDue(lastExport: string | null, earliestCreatedAt: string | null, now: Date = new Date()): boolean {
  if (!earliestCreatedAt) return false;
  if (now.getTime() - new Date(earliestCreatedAt).getTime() < 14 * DAY) return false;
  if (!lastExport) return true;
  return now.getTime() - new Date(lastExport).getTime() > 30 * DAY;
}
