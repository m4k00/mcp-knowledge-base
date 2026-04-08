import type { Database } from '../storage/database.js';
import { getAllDocuments } from '../storage/documents.js';

export interface TopicEntry {
  tag: string;
  documentCount: number;
  documents: string[];
}

export function listTopics(
  db: Database,
  params: { category?: string }
): TopicEntry[] {
  let docs = getAllDocuments(db);

  // Filter by category if provided
  if (params.category) {
    const needle = params.category.toLowerCase();
    docs = docs.filter(
      (d) => d.category !== null && d.category.toLowerCase() === needle
    );
  }

  // Build tag → Set<title> map
  const tagMap = new Map<string, Set<string>>();

  for (const doc of docs) {
    let tags: string[] = [];
    try {
      tags = JSON.parse(doc.tags) as string[];
    } catch {
      tags = [];
    }

    for (const tag of tags) {
      if (!tagMap.has(tag)) {
        tagMap.set(tag, new Set());
      }
      tagMap.get(tag)!.add(doc.title);
    }
  }

  if (tagMap.size === 0) {
    return [];
  }

  const result: TopicEntry[] = Array.from(tagMap.entries()).map(([tag, titleSet]) => ({
    tag,
    documentCount: titleSet.size,
    documents: Array.from(titleSet).sort(),
  }));

  // Sort by documentCount descending, then alphabetically by tag
  result.sort((a, b) => {
    if (b.documentCount !== a.documentCount) {
      return b.documentCount - a.documentCount;
    }
    return a.tag.localeCompare(b.tag);
  });

  return result;
}
