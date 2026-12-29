# Security Specification — KIBERone Laptop Diagnostics

## 1. Data Invariants
1. Every document across `locations`, `laptops`, `laptops/{laptopId}/reports`, `agent_commands`, `activity_logs`, and `school_settings` belongs to a verified `ownerId` (`request.auth.uid`) or is managed by a verified admin (`k.lavrenuk1999@gmail.com` with `email_verified == true` or doc in `/admins/{uid}`).
2. `locationKey` is strictly limited to `'pobeda'` or `'mongora'` (no virtual reserve/repair locations).
3. `usageStatus` is strictly `'active'`, `'reserve'`, or `'repair'`.
4. `agent_commands.commandType` is strictly limited to the 8 pre-approved safe PowerShell scenarios (`clean_temp`, `reset_network`, `defender_quick_scan`, `check_system_files`, `trim_startup`, `identify_screen`, `reboot_graceful`, `collect_report_now`).
5. Subcollection `/laptops/{laptopId}/reports/{reportId}` uses the Master Gate `get()` on the parent laptop document to verify ownership.
6. All `ownerId` and `createdAt` fields are immutable on update. All `createdAt`/`updatedAt` timestamps must equal `request.time`.
7. All `allow list` queries enforce `resource.data.ownerId == request.auth.uid || isAdmin()`.
8. Terminal states (`done`, `error`) on `agent_commands` cannot be reopened by non-admin users.

## 2. Adversarial Payloads Tested ("Dirty Dozen")
1. Unauthenticated read on `/laptops` → DENIED
2. Unverified email spoofing admin email `k.lavrenuk1999@gmail.com` with `email_verified: false` → DENIED
3. Creating a laptop with `ownerId` set to another user's UID → DENIED
4. Creating a laptop with shadow field `isAdmin: true` → DENIED
5. Updating `laptops` with `locationKey: "sklad"` (invalid enum) → DENIED
6. Creating `agent_commands` with arbitrary commandType `"exec_powershell"` → DENIED
7. Injecting a 500-char garbage ID into `/laptops/{laptopId}` → DENIED
8. Modifying `ownerId` or `createdAt` during laptop update → DENIED
9. Spoofing `updatedAt` with a client-supplied past timestamp → DENIED
10. Uploading a 20KB string into `summaryShort` (max 600 chars) → DENIED
11. Reading another user's `/laptops/{laptopId}/reports/{reportId}` subcollection → DENIED
12. Reopening a completed (`status: "done"`) `agent_commands` record as non-admin → DENIED
