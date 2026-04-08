import OpenAI from 'openai';

const BATCH_SIZE = 100;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Batch embed an array of texts using the OpenAI embeddings API.
 * Splits into batches of at most BATCH_SIZE to stay within token limits.
 * Retries on 429 or 5xx errors up to MAX_RETRIES times.
 *
 * @returns number[][] — one embedding vector per input text, in order.
 */
export async function generateEmbeddings(
  texts: string[],
  apiKey: string,
  model: string
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const client = new OpenAI({ apiKey });
  const results: number[][] = [];

  for (let batchStart = 0; batchStart < texts.length; batchStart += BATCH_SIZE) {
    const batch = texts.slice(batchStart, batchStart + BATCH_SIZE);

    let attempt = 0;
    while (true) {
      try {
        const response = await client.embeddings.create({ model, input: batch });
        // Sort by index to maintain original order
        const sorted = response.data.slice().sort((a, b) => a.index - b.index);
        for (const item of sorted) {
          results.push(item.embedding);
        }
        break; // success — move on to next batch
      } catch (err: unknown) {
        attempt++;

        const isRetryable = isRetryableError(err);
        if (isRetryable && attempt < MAX_RETRIES) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }

        // Non-retryable or exhausted retries
        throw err;
      }
    }
  }

  return results;
}

/**
 * Determine whether an OpenAI API error should trigger a retry.
 * Retries on rate-limit (429) and server errors (5xx).
 */
function isRetryableError(err: unknown): boolean {
  if (err instanceof OpenAI.APIError) {
    return err.status === 429 || (err.status >= 500 && err.status < 600);
  }
  return false;
}

/**
 * Serialize a number[] embedding to a Buffer (Float32 little-endian) for
 * storage as a SQLite BLOB.
 */
export function embeddingToBuffer(embedding: number[]): Buffer {
  const floatArray = new Float32Array(embedding);
  return Buffer.from(floatArray.buffer);
}

/**
 * Deserialize a Buffer (Float32 little-endian) back to a number[] embedding.
 */
export function bufferToEmbedding(buf: Buffer): number[] {
  const floatArray = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  return Array.from(floatArray);
}
