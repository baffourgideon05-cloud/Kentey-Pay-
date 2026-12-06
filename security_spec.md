# Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every Firestore path not explicitly granted in `firestore.rules` is denied (`allow read, write: if false`).
2. **PII Isolation (`customers` & `paymentAttempts`)**: Customer full name, store name, email, phone, and referrer details are readable only by the verified document owner (`ownerUid == request.auth.uid`) or a verified admin (`isAdmin()`). No unauthenticated reads or cross-customer list scraping is possible.
3. **Secret Isolation**: Paystack secret keys (`sk_live_*` / `sk_test_*`) and password hashes are never stored in `siteConfig/public` or `customers` documents.
4. **No Self-Marking Paid (State Shortcutting Guard)**: Non-admin creators of a `customers` or `paymentAttempts` document can only create `status: 'pending'` with `amountPaid == 0` and cannot transition a record to `paid` or modify `amountPaid`, `paymentReference`, or `paymentStatus`.
5. **Terminal State Locking**: Once a `customers` record reaches `paymentStatus == 'paid'`, non-admin updates are completely blocked; only `isAdmin()` can correct records.
6. **Temporal & Ownership Integrity**: `createdAt` and `updatedAt` are strictly validated against `request.time`, and `ownerUid` and `createdAt` remain immutable on updates.
7. **Admin Privilege Protection**: Admin access requires `request.auth != null && request.auth.token.email_verified == true` and either a trusted `/admins/{uid}` document or a verified bootstrapped admin email (`baffourgideon05@gmail.com` or `linebirdfacilitiesmanagement@gmail.com`). Unverified emails are always rejected.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Ghost Field Injection on Customer Create**: `customers/c1` payload includes extra `isAdmin: true` or `passwordHash: "leak"` field -> blocked by `keys().hasOnly(...)`.
2. **Self-Mark Paid Shortcut**: Non-admin customer creates `customers/c2` with `paymentStatus: "paid"` and `amountPaid: 150` -> blocked by pending-only create constraint.
3. **Cross-Owner Customer Read**: Signed-in user A tries `get(/customers/c_belongs_to_B)` -> blocked by `existing().ownerUid == request.auth.uid || isAdmin()`.
4. **Blanket Customer List Scrape**: Non-admin user tries `list(/customers)` without matching `ownerUid` -> blocked by `resource.data.ownerUid == request.auth.uid || isAdmin()`.
5. **Unverified Admin Email Spoof**: Signed-in token with `email: "baffourgideon05@gmail.com"` and `email_verified: false` tries writing `/siteConfig/public` -> blocked by `request.auth.token.email_verified == true`.
6. **Terminal Paid Record Tampering**: Non-admin owner tries updating `amountPaid` or `storeName` on an already `paid` customer doc -> blocked by `existing().paymentStatus != 'paid'` and `affectedKeys().hasOnly(...)`.
7. **Ownership Hijack on Update**: User A tries updating `ownerUid` on their `customers/c1` doc to User B's UID -> blocked by `incoming().ownerUid == existing().ownerUid`.
8. **Backdated Timestamp Injection**: Write payload sets `createdAt` or `updatedAt` to a client string instead of `request.time` -> blocked by `== request.time`.
9. **Resource Exhaustion / Oversized ID**: Attempt to write `/customers/<1500-char-id>` -> blocked by `isValidId(customerId)`.
10. **Non-Admin Storefront Defacement**: Signed-in regular customer tries updating `/siteConfig/public` (`createAccountLink` hijack) -> blocked by `isAdmin()`.
11. **Unpublished Tutorial Scrape**: Unauthenticated or non-admin user tries `get` or `list` on `/tutorialVideos` where `isPublished == false` -> blocked by `existing().isPublished == true || isAdmin()`.
12. **Self-Promotion to `/admins/{uid}`**: Non-admin user tries creating `/admins/<myUid>` with `role: "admin"` -> blocked by `isAdmin()`.
