/** Which files are safety copies, and which to keep. */
export const SAFETY_COPIES = 3;

export const safetyName = (demo: boolean, at: number) => `safety-${demo ? 'demo' : 'real'}-${at}.json`;

export function isSafetyCopy(name: string, demo: boolean): boolean {
  // The single copy kept by earlier versions of the app counts too.
  if (name === (demo ? 'bago-i-restore-demo.json' : 'bago-i-restore.json')) return true;
  return new RegExp(`^safety-${demo ? 'demo' : 'real'}-\\d+\\.json$`).test(name);
}

export const newestFirst = <T extends { backup: { createdAt: number } }>(copies: T[]) =>
  [...copies].sort((a, b) => b.backup.createdAt - a.backup.createdAt);
