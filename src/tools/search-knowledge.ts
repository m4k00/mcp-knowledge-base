import type { Database } from '../storage/database.js';
import type { Config } from '../config.js';
import { generateEmbeddings } from '../ingestion/embedder.js';
import { embeddingCache } from '../search/cache.js';
import { rankChunks } from '../search/similarity.js';
import { getAllDocuments } from '../storage/documents.js';

export interface SearchResult {
  content: string;
  filePath: string;
  title: string;
  score: number;
  chunkIndex: number;
}

export async function searchKnowledge(
  db: Database,
  config: Config,
  params: { query: string; topN?: number; tags?: string[] }
): Promise<SearchResult[]> {
  // Validate: empty query returns no results
  if (!params.query || params.query.trim() === '') {
    console.error('[MCP KB] search_knowledge called with empty query — returning []');
    return [];
  }

  // Generate embedding for the query
  const embeddings = await generateEmbeddings(
    [params.query],
    config.openaiApiKey,
    config.embeddingModel
  );
  const queryEmbedding = embeddings[0];

  // Ensure cache is loaded
  if (!embeddingCache.isLoaded()) {
    embeddingCache.load(db);
  }

  let candidates = embeddingCache.getChunks();

  // If no chunks, knowledge base is empty
  if (candidates.length === 0) {
    return [];
  }

  // Filter by tags if provided
  if (params.tags && params.tags.length > 0) {
    const allDocs = getAllDocuments(db);
    const docTagsMap = new Map<number, string[]>();
    for (const doc of allDocs) {
      let parsedTags: string[] = [];
      try {
        parsedTags = JSON.parse(doc.tags) as string[];
      } catch {
        parsedTags = [];
      }
      docTagsMap.set(doc.id, parsedTags);
    }

    const filterTags = params.tags;
    candidates = candidates.filter((chunk) => {
      const docTags = docTagsMap.get(chunk.document_id) ?? [];
      return filterTags.some((t) => docTags.includes(t));
    });
  }

  if (candidates.length === 0) {
    return [];
  }

  const topN = params.topN ?? config.topN;
  const scored = rankChunks(queryEmbedding, candidates, topN);

  // Enrich results with document title and file path
  const allDocs = getAllDocuments(db);
  const docMap = new Map(allDocs.map((d) => [d.id, d]));

  return scored.map((chunk) => {
    const doc = docMap.get(chunk.documentId);
    return {
      content: chunk.content,
      filePath: doc?.file_path ?? '',
      title: doc?.title ?? '',
      score: chunk.score,
      chunkIndex: chunk.chunkIndex,
    };
  });
}
