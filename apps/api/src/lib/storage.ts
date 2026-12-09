import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';

export interface Storage {
  put(buffer: Buffer, ext: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

/** Local disk adapter. Keys are generated server-side; user filenames never touch the filesystem. */
class DiskStorage implements Storage {
  private root = path.resolve(env.STORAGE_DIR);
  private resolve(key: string) {
    if (!/^[0-9a-f-]{36}(\.[a-z0-9]{1,8})?$/.test(key)) throw new Error('Invalid storage key');
    return path.join(this.root, key);
  }
  async put(buffer: Buffer, ext: string) {
    await mkdir(this.root, { recursive: true });
    const key = `${randomUUID()}${ext ? `.${ext}` : ''}`;
    await writeFile(this.resolve(key), buffer);
    return key;
  }
  get(key: string) {
    return readFile(this.resolve(key));
  }
  async remove(key: string) {
    await rm(this.resolve(key), { force: true });
  }
}

export const storage: Storage = new DiskStorage();
