import type { Database } from './database.js';

export interface DocumentRow {
  id: number;
  file_path: string;
  title: string;
  tags: string;          // JSON-serialised string array
  category: string | null;
  content_hash: string;
  indexed_at: string;    // ISO 8601 timestamp
  chunk_count: number;
}

export interface DocumentInsert {
  file_path: string;
  title: string;
  tags: string;
  category: string | null;
  content_hash: string;
  indexed_at: string;
  chunk_count: number;
}

/** Insert a new document record and return the generated row id. */
export function insertDocument(db: Database, doc: DocumentInsert): number {
  const stmt = db.prepare<
    [string, string, string, string | null, string, string, number],
    { lastInsertRowid: number | bigint }
  >(`
    INSERT INTO documents (file_path, title, tags, category, content_hash, indexed_at, chunk_count)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    doc.file_path,
    doc.title,
    doc.tags,
    doc.category,
    doc.content_hash,
    doc.indexed_at,
    doc.chunk_count
  );

  return Number(result.lastInsertRowid);
}

/** Update mutable fields on an existing document record. */
export function updateDocument(
  db: Database,
  filePath: string,
  updates: Partial<Omit<DocumentInsert, 'file_path'>>
): void {
  const fields = Object.keys(updates) as Array<keyof typeof updates>;
  if (fields.length === 0) return;

  const setClauses = fields.map((f) => `${f} = ?`).join(', ');
  const values = fields.map((f) => updates[f] as unknown);

  db.prepare(`UPDATE documents SET ${setClauses} WHERE file_path = ?`).run(
    ...values,
    filePath
  );
}

/** Delete a document (and its cascaded chunks) by file path. */
export function deleteDocument(db: Database, filePath: string): void {
  db.prepare('DELETE FROM documents WHERE file_path = ?').run(filePath);
}

/** Look up a single document by its file path. */
export function getDocumentByPath(
  db: Database,
  filePath: string
): DocumentRow | undefined {
  return db
    .prepare<[string], DocumentRow>('SELECT * FROM documents WHERE file_path = ?')
    .get(filePath);
}

/** Return all document records. */
export function getAllDocuments(db: Database): DocumentRow[] {
  return db.prepare<[], DocumentRow>('SELECT * FROM documents ORDER BY id ASC').all();
}
