---
title: "TypeScript Best Practices"
tags: [typescript, best-practices, types]
category: "references"
---

# TypeScript Best Practices

A living reference for writing clean, safe, and maintainable TypeScript. These patterns reflect real-world experience with medium-to-large codebases.

## Strict Mode

Always enable strict mode in `tsconfig.json`. It catches entire classes of bugs at compile time:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "exactOptionalPropertyTypes": true
  }
}
```

`strict: true` enables `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes`, and more. The additional flags above (`noUncheckedIndexedAccess` especially) are highly recommended — they force you to handle `undefined` when accessing array elements or object keys, eliminating a huge source of runtime errors.

## Type vs Interface

Use **`interface`** for object shapes that describe the "shape of a thing" (especially when you expect extension or declaration merging). Use **`type`** for everything else: unions, intersections, mapped types, and aliases for primitives.

```typescript
// Prefer interface for object shapes
interface User {
  id: number;
  name: string;
  email: string;
}

// Extend interfaces naturally
interface AdminUser extends User {
  role: 'admin' | 'superadmin';
}

// Use type for unions and complex operations
type Status = 'pending' | 'active' | 'archived';
type Nullable<T> = T | null;
type ReadonlyRecord<K extends string, V> = Readonly<Record<K, V>>;
```

One exception: avoid using `interface` in library code that's consumed externally, since interfaces are open to extension. `type` is closed by default, which is safer.

## Utility Types

Learn the built-in utility types — they eliminate a lot of boilerplate:

```typescript
interface Product {
  id: number;
  name: string;
  price: number;
  description: string;
}

// Partial — all fields optional (useful for update/patch operations)
type ProductUpdate = Partial<Product>;

// Pick — select a subset of fields
type ProductSummary = Pick<Product, 'id' | 'name' | 'price'>;

// Omit — exclude fields
type CreateProductInput = Omit<Product, 'id'>;

// Required — make all fields required (inverse of Partial)
type StrictProduct = Required<Product>;

// Record — map keys to a value type
type ProductCatalog = Record<string, Product>;

// ReturnType — infer return type of a function
async function fetchUser(id: number): Promise<User> { /* ... */ return {} as User; }
type FetchUserResult = Awaited<ReturnType<typeof fetchUser>>; // User
```

## Error Handling

TypeScript's `catch` clause types the error as `unknown` in strict mode (not `Error`). Handle this correctly:

```typescript
// ❌ Don't do this — unsafe cast
try {
  await riskyOperation();
} catch (err) {
  console.error((err as Error).message); // unsafe
}

// ✅ Type-narrow first
function isError(value: unknown): value is Error {
  return value instanceof Error;
}

try {
  await riskyOperation();
} catch (err) {
  if (isError(err)) {
    console.error(err.message);
  } else {
    console.error('Unknown error:', String(err));
  }
}
```

For result-based error handling (no exceptions), consider a simple `Result` type:

```typescript
type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

async function parseConfig(raw: string): Promise<Result<Config>> {
  try {
    const value = JSON.parse(raw) as Config;
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: isError(err) ? err : new Error(String(err)) };
  }
}

const result = await parseConfig(rawJson);
if (result.ok) {
  console.log(result.value);
} else {
  console.error(result.error.message);
}
```

## Async Patterns

Always type your async functions explicitly when the return type isn't immediately obvious:

```typescript
// ✅ Explicit return type prevents accidental widening
async function getUser(id: number): Promise<User | null> {
  const row = await db.query('SELECT * FROM users WHERE id = ?', [id]);
  return row ?? null;
}

// Use Promise.all for parallel operations
async function loadDashboard(userId: number) {
  const [user, posts, stats] = await Promise.all([
    getUser(userId),
    getPosts(userId),
    getStats(userId),
  ]);
  return { user, posts, stats };
}

// Use Promise.allSettled when you want all results regardless of failure
async function syncAll(ids: number[]) {
  const results = await Promise.allSettled(ids.map((id) => sync(id)));
  const failed = results
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => r.reason);
  if (failed.length > 0) console.warn('Some syncs failed:', failed);
}
```

Note the type guard `(r): r is PromiseRejectedResult` — this is the idiomatic way to filter `allSettled` results with full type safety.

## Project Structure Tips

Keep TypeScript projects organized around feature modules, not file types:

```
src/
  users/
    user.types.ts      # interfaces/types only
    user.service.ts    # business logic
    user.repository.ts # data access
    user.schema.ts     # zod/validation schemas
  orders/
    ...
  shared/
    result.ts          # shared utility types
    errors.ts          # error classes
  index.ts
```

Avoid `*.d.ts` files inside `src/` — they're hard to find and maintain. Keep type declarations co-located with the implementation files that use them.

Use `barrel files` (`index.ts`) sparingly — they help with public API clarity but can create circular dependency issues in large codebases. Prefer explicit imports when in doubt.

Enable `"moduleResolution": "bundler"` or `"node16"` in your `tsconfig.json` for correct ESM/CJS interop — the older `"node"` resolution is not accurate for modern module formats.
