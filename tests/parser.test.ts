import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { writeFile, mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { parseMarkdownFile } from '../src/ingestion/parser.js';

// ─── Temp directory helpers ───────────────────────────────────────────────────

let testDir: string;

beforeAll(async () => {
  testDir = join(tmpdir(), `mcp-kb-parser-test-${Date.now()}`);
  await mkdir(testDir, { recursive: true });
});

afterAll(async () => {
  await rm(testDir, { recursive: true, force: true });
});

async function writeTempFile(name: string, content: string): Promise<string> {
  const filePath = join(testDir, name);
  await writeFile(filePath, content, 'utf-8');
  return filePath;
}

// ─── Test 1: Frontmatter extraction ──────────────────────────────────────────

describe('parseMarkdownFile', () => {
  it('extracts title, tags, and category from frontmatter', async () => {
    const content = `---
title: "My Test Note"
tags: ["typescript", "testing"]
category: "Engineering"
---

## Overview

This is the body of the note. It contains some text that we can use to
verify that the frontmatter was stripped and the body was parsed correctly.
`;

    const filePath = await writeTempFile('frontmatter.md', content);
    const doc = await parseMarkdownFile(filePath, 500, 50);

    expect(doc.title).toBe('My Test Note');
    expect(doc.tags).toEqual(['typescript', 'testing']);
    expect(doc.category).toBe('Engineering');
  });

  // ─── Test 2: Fallback title from filename ───────────────────────────────────

  it('uses the filename stem as title when frontmatter has no title', async () => {
    const content = `---
tags: ["notes"]
---

## Section

Some content here without a title field in the frontmatter.
`;

    const filePath = await writeTempFile('my-cool-note.md', content);
    const doc = await parseMarkdownFile(filePath, 500, 50);

    expect(doc.title).toBe('my-cool-note');
    expect(doc.tags).toEqual(['notes']);
    expect(doc.category).toBeNull();
  });

  // ─── Test 3: Chunk splitting on headings ───────────────────────────────────

  it('produces multiple chunks when the file has ## section headings', async () => {
    const content = `---
title: "Multi-section Doc"
tags: []
---

## Introduction

This is the introduction section. It talks about the background and motivation
for the document. There is enough text here to form a coherent chunk.

## Details

This is the details section. It explains the specifics of the topic in more
depth than the introduction. It should become a separate chunk.

## Conclusion

The conclusion wraps everything up. It refers back to the introduction and
summarises the key takeaways from the details section.
`;

    const filePath = await writeTempFile('multi-section.md', content);
    const doc = await parseMarkdownFile(filePath, 500, 50);

    expect(doc.chunks.length).toBeGreaterThanOrEqual(3);
    // Each chunk should have a non-zero token count
    for (const chunk of doc.chunks) {
      expect(chunk.tokenCount).toBeGreaterThan(0);
      expect(chunk.content.trim().length).toBeGreaterThan(0);
    }
    // Chunk indices should be sequential starting at 0
    doc.chunks.forEach((chunk, i) => {
      expect(chunk.chunkIndex).toBe(i);
    });
  });

  // ─── Test 4: Fixed-size fallback for headingless documents ─────────────────

  it('falls back to fixed-size chunking when there are no ## headings', async () => {
    // Build a large body with no headings — enough words to exceed a small chunkSize
    const paragraph = 'The quick brown fox jumps over the lazy dog. '.repeat(30);
    const content = `---
title: "Wall of Text"
---

${paragraph}
`;

    const filePath = await writeTempFile('no-headings.md', content);
    // Use a tiny chunkSize so we definitely get multiple chunks
    const doc = await parseMarkdownFile(filePath, 20, 5);

    expect(doc.chunks.length).toBeGreaterThan(1);
    for (const chunk of doc.chunks) {
      expect(chunk.content.trim().length).toBeGreaterThan(0);
    }
  });

  // ─── Test 5: Empty file produces empty chunks ──────────────────────────────

  it('handles an empty file without crashing and returns an empty chunks array', async () => {
    const filePath = await writeTempFile('empty.md', '');
    const doc = await parseMarkdownFile(filePath, 500, 50);

    expect(doc.chunks).toEqual([]);
    expect(doc.title).toBe('empty');
    expect(doc.tags).toEqual([]);
    expect(doc.category).toBeNull();
    expect(doc.content).toBe('');
  });
});
