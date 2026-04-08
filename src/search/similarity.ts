import { bufferToEmbedding } from '../ingestion/embedder.js';

export interface ScoredChunk {
  chunkId: number;
  documentId: number;
  content: string;
  score: number;
  chunkIndex: number;
}

/**
 * Compute cosine similarity between two vectors.
 * Returns a value in [-1, 1]. Returns 0 if either vector has zero magnitude.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }

  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;

  return dot / denom;
}

/**
 * Given a query embedding and a list of candidate chunks, return the top-N
 * chunks ranked by descending cosine similarity.
 * Chunks with null embeddings are skipped.
 */
export function rankChunks(
  queryEmbedding: number[],
  candidates: Array<{
    id: number;
    document_id: number;
    content: string;
    embedding: Buffer | null;
    chunk_index: number;
  }>,
  topN: number
): ScoredChunk[] {
  const scored: ScoredChunk[] = [];

  for (const candidate of candidates) {
    if (candidate.embedding === null) continue;

    const vec = bufferToEmbedding(candidate.embedding);
    const score = cosineSimilarity(queryEmbedding, vec);

    scored.push({
      chunkId: candidate.id,
      documentId: candidate.document_id,
      content: candidate.content,
      score,
      chunkIndex: candidate.chunk_index,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topN);
}
