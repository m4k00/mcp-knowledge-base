import { readdir } from 'fs/promises';
import { join, resolve } from 'path';

/**
 * Recursively walks `dirPath` and returns the absolute paths of every `.md`
 * file found, skipping any file or directory whose name starts with `.`.
 */
export async function scanKnowledgeDir(dirPath: string): Promise<string[]> {
  const absDirPath = resolve(dirPath);
  const results: string[] = [];

  async function walk(currentDir: string): Promise<void> {
    const entries = await readdir(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      // Skip hidden entries
      if (entry.name.startsWith('.')) continue;

      const fullPath = join(currentDir, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        results.push(fullPath);
      }
    }
  }

  await walk(absDirPath);
  return results;
}
