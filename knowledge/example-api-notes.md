---
title: "REST API Design Notes"
tags: [api, rest, http, backend]
category: "notes"
---

# REST API Design Notes

Quick reference for REST API design principles I keep coming back to. Focused on practical, real-world decisions rather than strict academic REST.

## Resource Naming

Resources should be **nouns**, not verbs. Use plural forms consistently:

```
✅  GET  /users
✅  GET  /users/:id
✅  POST /users
✅  GET  /users/:id/posts

❌  GET  /getUser
❌  POST /createUser
❌  GET  /user/:id/getPostList
```

Use kebab-case for multi-word resources (`/project-members`, not `/projectMembers` or `/project_members`). Keep URLs lowercase always.

Nested resources are fine for clear ownership relationships, but don't go deeper than 2 levels: `/users/:id/posts/:postId` is fine. `/users/:id/posts/:postId/comments/:commentId/likes` is not — flatten the path or provide a direct `/likes/:id` endpoint.

## HTTP Methods

Use HTTP methods semantically:

| Method | Purpose | Idempotent? | Safe? |
|--------|---------|-------------|-------|
| `GET` | Retrieve a resource | ✅ | ✅ |
| `POST` | Create a resource | ❌ | ❌ |
| `PUT` | Replace a resource entirely | ✅ | ❌ |
| `PATCH` | Partially update a resource | ❌* | ❌ |
| `DELETE` | Remove a resource | ✅ | ❌ |

\* PATCH idempotency depends on implementation.

Prefer `PATCH` over `PUT` for updates — clients rarely need to send the entire resource body, and `PUT` has surprising semantics (it implies omitted fields should be cleared). Use `PUT` only when the client fully owns the resource state (file uploads, for example).

## Status Codes

Use the right status codes — they carry semantic meaning that clients rely on:

```
200 OK          — success, response body contains data
201 Created     — resource created; include Location header
204 No Content  — success, no response body (DELETE, some PATCH)
400 Bad Request — malformed input / validation failed
401 Unauthorized — not authenticated (confusing name, I know)
403 Forbidden    — authenticated but not allowed
404 Not Found    — resource doesn't exist
409 Conflict     — state conflict (duplicate key, optimistic lock)
422 Unprocessable Entity — syntactically valid but semantically wrong
429 Too Many Requests    — rate limit hit; include Retry-After header
500 Internal Server Error — unexpected server failure
503 Service Unavailable   — server overloaded or down
```

Always return a consistent error body shape:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Email address is required.",
    "field": "email"
  }
}
```

Use machine-readable `code` strings alongside human-readable `message` so clients can handle errors programmatically without parsing strings.

## Versioning

Version at the URL path level — it's explicit and easy to route:

```
https://api.example.com/v1/users
https://api.example.com/v2/users
```

Alternatives exist (Accept header versioning, subdomain versioning) but URL versioning is the most tooling-friendly and easiest to document.

Start versioned at `v1` from day one, even in prototypes — retrofitting versioning is painful. Move resources to `v2` only when you have a **breaking** change. Adding optional fields, new endpoints, or new response fields are **not** breaking changes.

Deprecation process: announce deprecation date in docs and via `Deprecation` and `Sunset` response headers, then remove.

## Authentication Patterns

For most APIs, use **Bearer token** authentication via the `Authorization` header:

```
Authorization: Bearer <token>
```

Common token schemes:
- **JWT (JSON Web Tokens):** Self-contained, signed tokens. Great for stateless APIs. Be careful with expiry — use short-lived access tokens (15min) + longer-lived refresh tokens.
- **API Keys:** Simple, static keys for machine-to-machine or developer access. Store server-side (hashed), scope them to specific permissions, support rotation.
- **OAuth 2.0:** For delegated user authorization (third-party app access). Use PKCE for public clients. Don't implement from scratch — use a library or managed service.

Never put credentials in query parameters — they appear in server logs, browser history, and CDN access logs:

```
❌  GET /users?api_key=secret123
✅  GET /users  +  Authorization: Bearer secret123
```

For internal service-to-service APIs on a private network, mTLS or HMAC-signed requests are solid options alongside API keys.

**Pagination:** prefer cursor-based pagination (stable, performant at scale) over offset/limit, especially for feeds and large tables where rows can be inserted during traversal.
