# Security Specification — Zacma AI Video Studio

## Data Invariants
1. A `VideoProject` must belong to a verified authenticated user (`ownerId == request.auth.uid`), and `ownerId` and `createdAt` are immutable after creation.
2. A `ProjectAsset` cannot exist without an existing parent `VideoProject` owned by the same user (`get(.../projects/{projectId}).data.ownerId == request.auth.uid`).
3. Non-admin users can never self-assign `role: "admin"`, upgrade their `plan`, or increase their `credits` balance.
4. Personally Identifiable Information (`email`) in `/users/{userId}` is readable only by the owning user or an admin.
5. Admin privileges require `request.auth.token.email_verified == true` for the bootstrapped admin email (`zekimuluken@gmail.com`) or membership in `/admins/{uid}`.
6. All document IDs match `^[a-zA-Z0-9_\-]+$` with maximum length 128 characters, and every string/list field enforces strict type and size bounds.
7. All `createdAt` and `updatedAt` timestamps must match `request.time`.
8. Every `allow list` query enforces `resource.data.ownerId == request.auth.uid || isAdmin()` (never client-only filtering).
9. `AuditLog` entries are append-only (`update` and `delete` denied for everyone) and `actorId` must equal `request.auth.uid`.
10. `ProviderConfig` records store only metadata (provider name, model label, environment variable name) — never API keys — and are readable/writable strictly by admins.

## Adversarial Payloads ("Dirty Dozen")
1. Self-promotion on user signup: `{ uid: "u1", role: "admin", plan: "business", credits: 99999 }` -> DENIED
2. Shadow field injection on project create: `{ id: "p1", ownerId: "u1", ..., isVerified: true }` -> DENIED
3. Spoofed project ownership on create: `{ id: "p1", ownerId: "victim-uid", ... }` -> DENIED
4. Unverified admin email spoof: `token: { email: "zekimuluken@gmail.com", email_verified: false }` -> DENIED
5. Cross-user PII read: `GET /users/victim-uid` as `attacker-uid` -> DENIED
6. Blank list query scraping: `LIST /projects` without `where("ownerId", "==", uid)` -> DENIED
7. Owner tampering on project update: `{ ownerId: "other-uid" }` -> DENIED
8. Credit inflation on user update: `{ credits: 500 }` when existing is `10` -> DENIED
9. Oversized ID poisoning: `id: "a".repeat(200)` or `id: "../etc/passwd"` -> DENIED
10. Value poisoning on storyboard update: `{ storyboard: "not-a-list" }` or `{ title: 12345 }` -> DENIED
11. Orphaned asset write: `CREATE /projects/nonexistent/assets/a1` -> DENIED
12. Fake client timestamp: `{ createdAt: Timestamp("1999-01-01") }` -> DENIED
