import fs = require('node:fs/promises');
import { setTimeout as delay } from 'node:timers/promises';

export async function renameWithRetry(source: string, destination: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try { await fs.rename(source, destination); return; }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '') || attempt >= 4) throw error;
      await delay(20 * 2 ** attempt);
    }
  }
}
