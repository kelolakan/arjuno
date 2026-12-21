# Security Specification — ArjunoPOS (Distributor Kopi Bubuk Pasuruan)

## 1. Data Invariants
1. **Strict Ownership & Admin Separation**: Every document across all 16 collections contains an immutable `ownerId` matching `request.auth.uid` on creation. Reads and list queries enforce `resource.data.ownerId == request.auth.uid` or verified bootstrapped admin (`kelolakan@gmail.com` with `email_verified == true`).
2. **Verified Identity Required**: All read and write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Path Variable Hardening**: All single-document operations (`get`, `create`, `update`, `delete`) validate document IDs against `^[a-zA-Z0-9_\-]+$` with max length 128.
4. **Schema Completeness & Zero Ghost Fields**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` runs the full `isValid<Entity>(incoming())` validator plus action-specific `affectedKeys().hasOnly(...)`.
5. **Temporal Integrity**: `createdAt == request.time` on create; `createdAt == existing().createdAt` and `updatedAt == request.time` on update.
6. **Bounded Arrays**: Embedded arrays (`orders.items <= 30`, `orders.payments <= 5`, `procurements.items <= 20`, `registers.movements <= 30`, `staff.permissions <= 15`) are strictly size-capped and first-element type checked.
7. **Terminal State Locking**: Orders with `status == 'refunded'`, procurements with `status == 'cancelled'`, and cash registers with `status == 'closed'` reject subsequent non-admin updates.
8. **Immutable Audit Trail**: `auditLogs` prohibits client updates and deletes.
9. **PII Isolation**: `customers` (phone, address) and `staff` (email) forbid blanket signed-in reads and restrict reads strictly to `ownerId == request.auth.uid` or verified admin.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/products/prod_1` with `auth == null`.
2. **Unverified Email Spoof**: Write `/products/prod_1` with `email: "kelolakan@gmail.com", email_verified: false`.
3. **Identity Spoofing on Create**: Create `/orders/ord_1` with `ownerId: "victim_uid"` while authenticated as `attacker_uid`.
4. **Ghost Field Shadow Write**: Create `/categories/cat_1` with valid fields plus `"isSuperAdmin": true`.
5. **Cross-Tenant PII Read**: `get` `/customers/cust_1` owned by `victim_uid` while signed in as `attacker_uid`.
6. **Blanket List Scraping**: `list` `/customers` without owner filter as non-admin user.
7. **ID Poisoning**: Create `/products/../../etc/passwd` or 500-char document ID.
8. **Client Timestamp Forgery**: Create `/expenses/exp_1` with hardcoded client `Date` instead of `request.time`.
9. **Immutable Field Tampering**: Update `/orders/ord_1` changing `ownerId` or `createdAt`.
10. **Terminal State Bypass**: Update `/registers/reg_1` whose existing `status == 'closed'` as non-admin.
11. **Value Poisoning on Update**: Update `/products/prod_1` setting `stock: "not_a_number"` or `name` > 120 chars.
12. **Audit Log Tampering**: Attempt `update` or `delete` on `/auditLogs/log_1`.
