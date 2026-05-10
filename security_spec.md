# Security Specification - Prompt Architect

## Data Invariants
1. **Ownership**: Every document in the `history` collection must have a `userId` that matches the authenticated user's UID.
2. **Immutability**: The `userId` and `createdAt` fields must not be changed after creation.
3. **Integrity**: All fields must be of the correct type and size. `rawInput` and `optimizedOutput` must be strings and not excessively large (e.g., < 1MB).
4. **Temporal**: `createdAt` must be set to the server timestamp during creation.

## The Dirty Dozen Payloads (Rejection Tests)
1. **Identity Spoofing**: Create a document with a `userId` that is not mine.
2. **Shadow Field**: Create a document with an extra secret field `isAdmin: true`.
3. **Malicious Update**: Change the `userId` of an existing document.
4. **Large Payload**: Attempt to save a 1MB string in `rawInput`.
5. **Unauthorized Read**: Attempt to read another user's document by ID.
6. **Blunt List Query**: Attempt to list all documents in `history` without a `userId` filter.
7. **Type Poisoning**: Send an array instead of a string for `rawInput`.
8. **Bypass Validation**: Update a document but remove a required field.
9. **Timestamp Spoofing**: Send a client-side date for `createdAt` instead of `serverTimestamp()`.
10. **Resource Exhaustion**: Use a document ID that is 10KB long.
11. **Outcome Manipulation**: If a "terminal state" existed, trying to revert it.
12. **PII Leak**: Trying to read a collection that hasn't been explicitly allowed.

## Red Team Checklist
- [ ] Identity Spoofing blocked?
- [ ] State Shortcutting blocked?
- [ ] Resource Poisoning blocked?
- [ ] AffectedKeys enforcement present?
