import type { Database } from '../storage/database.js';

export interface CachedChunk {
  id: number;
  document_id: number;
  content: string;
  embedding: Buffer | null;
  chunk_index: number;
}

/**
 * In-memory cache for all chunk embeddings.
 * Avoids repeated SQLite reads on every search query.
 */
export class EmbeddingCache {
  private chunks: CachedChunk[] = [];
  private loaded = false;

  /** Load all chunks from SQLite into memory. */
  load(db: Database): void {
    this.chunks = db
      .prepare<[], CachedChunk>(
        'SELECT id, document_id, content, embedding, chunk_index FROM chunks ORDER BY document_id ASC, chunk_index ASC'
      )
      .all();
    this.loaded = true;
  }

  /** Invalidate the cache and reload from SQLite. */
  reload(db: Database): void {
    this.chunks = [];
    this.loaded = false;
    this.load(db);
  }

  /** Return all cached chunks for similarity search. */
  getChunks(): CachedChunk[] {
    return this.chunks;
  }

  /** Whether the cache has been loaded at least once. */
  isLoaded(): boolean {
    return this.loaded;
  }
}

/** Singleton instance used by the server. */
export const embeddingCache = new EmbeddingCache();
