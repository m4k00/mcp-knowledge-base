import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { writeFile, mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { initDatabase } from '../src/storage/database.js';
import { getAllDocuments } from '../src/storage/documents.js';
import { getAllChunks } from '../src/storage/chunks.js';
import { indexKnowledgeBase } from '../src/ingestion/indexer.js';
import { rankChunks } from '../src/search/similarity.js';
import { embeddingToBuffer } from '../src/ingestion/embedder.js';
import type { Config } from '../src/config.js';

// ─── Mock generateEmbeddings ─────────────────────────────────────────────────
// Keep embeddingToBuffer / bufferToEmbedding real; replace only the API call.
// Returns directional unit vectors based on keywords in the chunk text:
//   TypeScript / generic → [1, 0, 0, 0]
//   Python   / decorator → [0, 1, 0, 0]
//   SQL      / index     → [0, 0, 1, 0]
//   (default)            → [0, 0, 0, 1]

vi.mock('../src/ingestion/embedder.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ingestion/embedder.js')>();
  return {
    ...actual,
    generateEmbeddings: vi.fn(async (texts: string[]) => {
      return texts.map((text: string) => {
        const lower = text.toLowerCase();
        if (lower.includes('typescript') || lower.includes('generic')) {
          return [1, 0, 0, 0];
        } else if (lower.includes('python') || lower.includes('decorator')) {
          return [0, 1, 0, 0];
        } else if (lower.includes('sql') || lower.includes('index')) {
          return [0, 0, 1, 0];
        }
        return [0, 0, 0, 1];
      });
    }),
  };
});

// ─── Test fixtures ────────────────────────────────────────────────────────────

const TS_CONTENT = `---
title: TypeScript Generics
tags: [typescript, generics, types]
category: programming
---

# TypeScript Generics

TypeScript generics allow you to write reusable, type-safe code that works across
multiple types without sacrificing type information.

## Generic Functions

A generic function uses a type parameter \`T\` to preserve the type of the argument
and return value:

\`\`\`typescript
function identity<T>(value: T): T {
  return value;
}
\`\`\`

## Generic Constraints

You can constrain a generic type parameter with \`extends\`:

\`\`\`typescript
function getLength<T extends { length: number }>(arg: T): number {
  return arg.length;
}
\`\`\`
`;

const PY_CONTENT = `---
title: Python Decorators
tags: [python, decorators, functions]
category: programming
---

# Python Decorators

Python decorators are a powerful way to modify or extend the behaviour of functions
or classes without changing their source code.

## Basic Decorator

A decorator is a callable that receives another function as an argument:

\`\`\`python
def my_decorator(func):
    def wrapper(*args, **kwargs):
        print("Before call")
        result = func(*args, **kwargs)
        print("After call")
        return result
    return wrapper

@my_decorator
def say_hello():
    print("Hello!")
\`\`\`

## functools.wraps

Use \`functools.wraps\` inside your Python decorator to preserve the original
function's metadata.
`;

const SQL_CONTENT = `---
title: SQL Indexing Strategies
tags: [sql, database, index, performance]
category: database
---

# SQL Indexing Strategies

SQL indexes are data structures that improve the speed of data retrieval operations
on a database table at the cost of additional storage and write overhead.

## B-Tree Indexes

The most common SQL index type is the B-Tree index, which is suitable for equality
and range queries:

\`\`\`sql
CREATE INDEX idx_users_email ON users (email);
\`\`\`

## Composite Indexes

A composite SQL index covers multiple columns and can satisfy queries that filter
on a prefix of those columns:

\`\`\`sql
CREATE INDEX idx_orders_user_date ON orders (user_id, created_at);
\`\`\`
`;

// ─── Shared state ─────────────────────────────────────────────────────────────

let testDir: string;
let db: ReturnType<typeof initDatabase>;
let config: Config;

beforeAll(async () => {
  testDir = join(tmpdir(), `mcp-kb-integration-test-${Date.now()}`);
  await mkdir(testDir, { recursive: true });

  await writeFile(join(testDir, 'typescript-generics.md'), TS_CONTENT, 'utf-8');
  await writeFile(join(testDir, 'python-decorators.md'), PY_CONTENT, 'utf-8');
  await writeFile(join(testDir, 'sql-indexing.md'), SQL_CONTENT, 'utf-8');

  db = initDatabase(':memory:');

  config = {
    knowledgeDir: testDir,
    embeddingModel: 'text-embedding-ada-002',
    chunkSize: 300,
    chunkOverlap: 50,
    topN: 5,
    openaiApiKey: 'test-key-not-used',
  };
});

afterAll(async () => {
  db.close();
  await rm(testDir, { recursive: true, force: true });
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('indexKnowledgeBase', () => {
  it('runs without error and reports indexed=3, errors=[]', async () => {
    const result = await indexKnowledgeBase(db, config);

    expect(result.errors).toEqual([]);
    expect(result.indexed).toBe(3);
    expect(result.skipped).toBe(0);
  });

  it('stores 3 documents with correct titles', () => {
    const docs = getAllDocuments(db);

    expect(docs).toHaveLength(3);

    const titles = docs.map((d) => d.title).sort();
    expect(titles).toContain('TypeScript Generics');
    expect(titles).toContain('Python Decorators');
    expect(titles).toContain('SQL Indexing Strategies');
  });

  it('stores chunks with non-null Buffer embeddings', () => {
    const chunks = getAllChunks(db);

    expect(chunks.length).toBeGreaterThan(0);

    for (const chunk of chunks) {
      expect(chunk.embedding).not.toBeNull();
      expect(Buffer.isBuffer(chunk.embedding)).toBe(true);
      expect((chunk.embedding as Buffer).byteLength).toBeGreaterThan(0);
    }
  });

  it('similarity search returns TypeScript content as top-1 for a TypeScript query', () => {
    const chunks = getAllChunks(db);

    // Query embedding points in the TypeScript direction
    const queryEmbedding = [1, 0, 0, 0];

    const results = rankChunks(queryEmbedding, chunks, 5);

    expect(results.length).toBeGreaterThan(0);

    // The top result should be from a TypeScript chunk
    const topContent = results[0].content.toLowerCase();
    expect(
      topContent.includes('typescript') || topContent.includes('generic')
    ).toBe(true);
  });

  it('incremental indexing skips all files on a second run (force=false)', async () => {
    const second = await indexKnowledgeBase(db, config, false);

    expect(second.errors).toEqual([]);
    expect(second.indexed).toBe(0);
    expect(second.skipped).toBe(3);
  });
});
