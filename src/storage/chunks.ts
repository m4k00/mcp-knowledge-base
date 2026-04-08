import type { Database } from './database.js';

export interface ChunkInsert {
  document_id: number;
  chunk_index: number;
  content: string;
  embedding: Buffer | null;
  token_count: number;
}

export interface ChunkRow {
  id: number;
  document_id: number;
  chunk_index: number;
  content: string;
  embedding: Buffer | null;
  token_count: number;
}

/** Batch-insert an array of chunks using a prepared statement inside a transaction. */
export function insertChunks(db: Database, chunks: ChunkInsert[]): void {
  if (chunks.length === 0) return;

  const stmt = db.prepare<
    [number, number, string, Buffer | null, number]
  >(`
    INSERT INTO chunks (document_id, chunk_index, content, embedding, token_count)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertMany = db.transaction((rows: ChunkInsert[]) => {
    for (const row of rows) {
      stmt.run(row.document_id, row.chunk_index, row.content, row.embedding, row.token_count);
    }
  });

  insertMany(chunks);
}

/** Delete all chunks belonging to a given document. */
export function deleteChunksByDocumentId(db: Database, documentId: number): void {
  db.prepare('DELETE FROM chunks WHERE document_id = ?').run(documentId);
}

/** Return every chunk row in the database. */
export function getAllChunks(db: Database): ChunkRow[] {
  return db.prepare<[], ChunkRow>('SELECT * FROM chunks ORDER BY document_id ASC, chunk_index ASC').all();
}

/** Return all chunks for a specific document. */
export function getChunksByDocumentId(db: Database, documentId: number): ChunkRow[] {
  return db
    .prepare<[number], ChunkRow>(
      'SELECT * FROM chunks WHERE document_id = ? ORDER BY chunk_index ASC'
    )
    .all(documentId);
}
