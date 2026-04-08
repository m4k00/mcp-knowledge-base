import { createHash } from 'crypto';
import { readFile } from 'fs/promises';

/**
 * Reads a file and returns its SHA-256 hex digest.
 */
export async function hashFile(filePath: string): Promise<string> {
  const content = await readFile(filePath);
  return createHash('sha256').update(content).digest('hex');
}
