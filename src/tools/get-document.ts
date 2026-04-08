import type { Database } from '../storage/database.js';
import { getAllDocuments } from '../storage/documents.js';
import fs from 'fs';

export interface DocumentResult {
  title: string;
  filePath: string;
  content: string;
  tags: string[];
  category: string | null;
  indexedAt: string;
}

export function getDocument(
  db: Database,
  params: { title?: string; filePath?: string }
): DocumentResult | null {
  // Validate: at least one param required
  if (!params.title && !params.filePath) {
    return null;
  }

  const allDocs = getAllDocuments(db);

  let found = allDocs.find(() => false); // undefined start

  if (params.filePath) {
    const needle = params.filePath.toLowerCase();
    found = allDocs.find(
      (d) =>
        d.file_path.toLowerCase().endsWith(needle) ||
        d.file_path.toLowerCase() === needle
    );
  }

  if (!found && params.title) {
    const needle = params.title.toLowerCase();
    // Exact match first
    found = allDocs.find((d) => d.title.toLowerCase() === needle);
    // Fallback: includes
    if (!found) {
      found = allDocs.find((d) => d.title.toLowerCase().includes(needle));
    }
  }

  if (!found) {
    return null;
  }

  // Read file from disk
  let content: string;
  try {
    content = fs.readFileSync(found.file_path, 'utf-8');
  } catch {
    content = '';
  }

  let tags: string[] = [];
  try {
    tags = JSON.parse(found.tags) as string[];
  } catch {
    tags = [];
  }

  return {
    title: found.title,
    filePath: found.file_path,
    content,
    tags,
    category: found.category,
    indexedAt: found.indexed_at,
  };
}
