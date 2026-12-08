# Stage 3B data preservation and cutover

## Current status

Original database **leaseguard** was identified from existing configuration and a read-only cluster inventory, not assumed. Destination is **leaseguard_deployment** in the same existing Atlas cluster. The approved live insert-only consolidation completed: 16 inserts, zero conflicts, all pre-existing hosted documents preserved, original database unchanged. Neither database was reset, replaced or deleted. Shared networking and deployment credentials were not changed.

Private snapshot BSON backups of both databases are under ignored `secrets/data-preservation/stage3b-initial/`. Directories are restricted; backup and manifest files are mode 0600. Manifests include collection counts, SHA-256 checksums and index definitions. Backups include all BSON types, IDs, password hashes, UID mappings, embedded photo references/histories and original timestamps. Do not upload this folder or private plans to GitHub. Copy it to an encrypted owner-controlled backup before cutover.

Both backups restored into new isolated databases `leaseguard_validation_src_261201` and `leaseguard_validation_dst_261201`. Document fingerprints matched exactly. Original/deployment collections and index definitions were retained. Isolated validation detected the same identity conflict as the initial live read-only plan. The explicit canonical mapping was validated before live approval.

## Approved isolated canonical mapping

The owner approved retaining the hosted same-UID landlord as canonical **for isolated validation only**. A private explicit mapping now validates equal UID/email and role, refuses privileged/inactive mappings, distinct usable source passwords and explicit source permission grants, and remaps only classified reference fields. Unclassified embedded references fail closed. The two duplicate accounts both had unusable Django passwords; the independent legacy account retains its hash unchanged.

The mapped isolated plan applied **16 inserts: 15 application documents and one identity-alias audit document**, with zero conflicts. The three duplicate user/profile/identity documents are represented by the canonical hosted identity and an audit record retaining their original IDs and hashes; the untouched source and BSON backups retain their complete original documents. All other source document IDs remain unchanged. No existing destination document is updated. The audit collection is `leaseguard_identity_aliases`.

Every existing restored destination document and every mapped application document was verified byte-for-byte by canonical BSON-aware fingerprint. Embedded Cloudinary references and histories were preserved; this does not claim a new live photo-download test. A repeat plan reports zero inserts and zero conflicts. Django role/ownership and existing UID lookups are checked against the isolated result; actual original-user production login awaits approved live cutover. **The same mapped consolidation is now approved and verified live; see Stage 4A outcome below.**

## Inventory at initial audit

| Collection | Original | Hosted | Proposed missing | Handling |
|---|---:|---:|---:|---|
| `accounts_accountprofile` | 2 | 4 | 2 | durable |
| `accounts_firebaseidentity` | 2 | 4 | 2 | durable |
| `accounts_passwordresetrequest` | 0 | 0 | 0 | temporary |
| `auth_group` | 0 | 0 | 0 | durable |
| `auth_group_permissions` | 0 | 0 | 0 | durable |
| `auth_permission` | 84 | 84 | 0 | metadata |
| `auth_user` | 3 | 4 | 3 | durable |
| `auth_user_groups` | 0 | 0 | 0 | durable |
| `auth_user_user_permissions` | 0 | 0 | 0 | durable |
| `django_admin_log` | 0 | 0 | 0 | metadata |
| `django_content_type` | 21 | 21 | 0 | metadata |
| `django_migrations` | 13 | 13 | 0 | metadata |
| `django_session` | 58 | 107 | 0 | temporary |
| `guided_inspections_guidedinspection` | 0 | 2 | 0 | durable |
| `guided_inspections_inspectionnotification` | 0 | 6 | 0 | durable |
| `guided_inspections_inspectiontemplate` | 1 | 1 | 1 | durable |
| `guided_inspections_landlordbaselinedraft` | 1 | 1 | 1 | durable |
| `guided_inspections_unitbaseline` | 0 | 1 | 0 | durable |
| `inspection_ai_usage` | 0 | 4 | 0 | temporary |
| `inspection_comparisons` | 0 | 2 | 0 | durable |
| `leaseguard_deployment_locks` | 0 | 0 | 0 | temporary |
| `maintenance_api_usage` | 0 | 0 | 0 | temporary |
| `maintenance_inspectionappointment` | 0 | 0 | 0 | durable |
| `maintenance_maintenancerequest` | 0 | 7 | 0 | durable |
| `maintenance_policyconsent` | 2 | 4 | 2 | durable |
| `maintenance_property` | 1 | 4 | 1 | durable |
| `maintenance_property_managers` | 1 | 4 | 1 | durable |
| `maintenance_tenantinvitation` | 3 | 2 | 3 | durable |
| `maintenance_unit` | 1 | 5 | 1 | durable |
| `maintenance_unitassignment` | 1 | 2 | 1 | durable |

The 18 proposed missing durable documents include three users, two role profiles, two Firebase mappings, one property, manager relation, unit, assignment, inspection template and baseline draft, three invitation records and two consents. These are **proposals**, not completed inserts. Original guided submissions, maintenance requests, approved baselines and AI findings were empty at audit; hosted records in these collections remain preserved.

No source/destination `_id` collisions were found. One verified Firebase landlord UID exists under different Django user/profile/identity IDs across the two databases. Its role matches on both sides. This produces six warnings: account-email collision, two identity conflicts (UID/email), and three actual unique-index collisions. There are no missing relational targets in the proposed union. Do not merge by email or pick one profile silently.

All six stored UID/email mappings (two original, four hosted) were checked read-only against the existing Firebase project and matched. No Firebase accounts, passwords, verification flags or providers were changed. The original legacy user without a Firebase mapping remains a legacy account; no mailbox-only linking is allowed.

Private `plan.json` files contain IDs and document-level conflict details. Public summaries omit private addresses, records and connection strings. A final decision must identify the canonical account and review every dependent reference before any conflict resolution is applied. This implementation intentionally refuses a conflicting plan rather than applying a partial migration or inventing an account merge.

Both databases have 13 Django migration records covering the same application migration names. The target keeps its own migration/content-type/permission catalogs. Do not copy source migration history. Groups and explicit permission relations are inventoried; missing foreign keys block migration. Sessions, password-reset work queues, usage counters and operational locks are backed up but excluded from application consolidation. Unknown nonempty collections also block apply until classified.

## Utility and validation

`scripts/data_preservation.py` provides:

- `backup`: BSON snapshots and checksummed index manifests, private files, no overwrite.
- `restore-validation`: exact backup restoration into a **new** `leaseguard_validation_…` database only; refuses existing databases.
- `plan`: read-only dry run, additive deterministic defaults, actual unique/partial-index checks, Firebase identity/account-email conflicts, foreign keys and comparison owners; private full plan and public-safe count summary.
- `apply`: insert-only transaction, reviewed exact plan fingerprint, fail closed on conflicts or destination drift, exact post-insert verification. A live target additionally requires `--approved-live-cutover` and owner approval. It never updates/deletes application records.

Example read-only plan (environment supplies the existing URI privately):

```sh
venv/bin/python scripts/data_preservation.py plan \
  --source leaseguard --destination leaseguard_deployment \
  --directory secrets/data-preservation/new-review
```

Eighteen migration/cutover safety tests cover BSON/ID/hash preservation, repeatability, destination protection, identity/email collisions, foreign keys, temporary records, actual partial uniqueness unknown collections, approved canonical mapping, embedded reference classification, password/permission preservation and the disabled-by-default write pause. Both real backup restores and isolated-copy dry runs were also performed. Conflict refusal is a successful safety check; it is not a successful migration.

## Required owner decision and cutover procedure

1. The isolated canonical-account mapping is approved and validated. Review the final private plan, refreshed counts and digest; approval for the isolated copy does not authorize live application.
2. Recheck live Firebase UID/email mappings read-only and preserve the approved mapping file. Do not broaden it to any other account.
3. Coordinate a short write pause on **both** applications and stop background mutation tasks. Hosted `DATA_MIGRATION_WRITE_PAUSED=true` rejects unsafe HTTP methods, including admin/auth mutations, while health and safe reads remain available. It is **false by default and has not been enabled**. Wait for in-flight writes to drain; separately stop original-database writers/teammate clients. This middleware does not stop direct database scripts or old application versions. Do not rely on a UI banner alone.
4. Take fresh consistent backups and verify source/target schema and plan fingerprints. Obtain owner approval for the exact final counts and plan digest.
5. Apply the reviewed insert-only plan in one majority-write transaction while writes remain paused. Any error aborts the transaction.
6. Verify BSON data, role-scoped records, UID mappings, private references and historical decisions. Set the hosted pause back to false and coordinate resuming original writers, then test representative supported sign-ins. Record pause state even on failure; do not leave the application paused accidentally. Keep the original database intact.

Before commit, aborting the transaction is rollback. After commit, do not blindly restore an old database over newer writes. Keep writes paused, preserve a post-cutover snapshot, and restore backups to another isolated database for recovery. Any removal of inserted records or replacement of the live database requires a separately reviewed recovery plan and owner approval. There is no automatic destructive rollback command.

Application approval fingerprints exclude the explicitly classified sessions, usage counters and operational locks. Safe GET requests and MongoDB TTL cleanup may change these while mutations are paused; those changes do not alter the insert-only application plan. Their inventory counts and complete BSON remain in private backups. Any durable application, identity, schema/catalog or planned-insert change still invalidates the reviewed digest. These operational collections are never updated by migration.

If a network/commit result is uncertain, do not assume rollback or retry blindly. Verify the target audit/inserted IDs and current plan first; an already completed insert-only migration must produce a zero-insert repeat plan.

## Stage 4A refreshed safeguards

The reviewed digest now covers both source and destination collection options and
index definitions, preserving compound-index key order. Document and index
enumeration order is normalized. Operational collections (including durable job
leases/cursors) remain fully backed up but excluded from application fingerprints.
Both catalogs are rechecked before applying. New collection creation is listed in
the reviewed plan; only the known alias audit collection may be created implicitly
inside the snapshot transaction, after exact digest verification. Other missing
destination schemas block application for review. No pre-approval DDL is performed.
[MongoDB documents implicit collection creation with snapshot transactions](https://www.mongodb.com/docs/manual/core/transactions/).

Stage 4 local verification: the full backend suite passed **236 tests**, including
transaction abort after application writes, implicit alias creation rollback,
source/destination index and validator drift, deterministic ordering and scheduler
concurrency/failure tests. Fresh private backups and a new isolated restore are
under `secrets/data-preservation/stage4a-fresh/`. Read-only Firebase checks matched
two original and five hosted UID/email mappings. The current live preview has
16 inserts and zero conflicts; its private final review includes the exact new
digest. That initial Stage 4A digest was superseded after one hosted login timestamp
changed before the write pause. The owner approved the refreshed paused-state plan
before execution. Earlier Stage 3B and initial Stage 4A digests are obsolete.

## Stage 4A live outcome

The owner confirmed all original writers stopped and explicitly approved the
paused-state digest `f99cd60418c0fbd63192a153be52962eb41fff0ca7fdc239ac72337f5017f492`.
The hosted mutation pause was verified with 503 responses and health 200; in-flight
requests drained for 120 seconds. Fresh private checksummed snapshots, exact plan,
repeat plan and verified result are in ignored `secrets/data-preservation/stage4a-cutover/`.

The insert transaction committed **16 documents**. Post-commit BSON fingerprints
confirmed every existing destination document unchanged, every insertion exact,
the original database and schema unchanged, and the destination schema matching
its reviewed definitions plus the alias collection. Repeat planning returned
**zero inserts and zero conflicts**. Django model queries verified the original
UID mappings, roles, units/assignments and nonaliased password hashes. No real-user
password was changed, Firebase identity replaced or photo deleted. Original-user
interactive sign-in was not repeated; read-only identity/relationship checks are
reported separately from interactive acceptance.

One original account has no Firebase mapping and an unusable legacy Django hash.
It is preserved as-is, not activated by matching an email address. That account
requires owner-reviewed identity proof and an explicitly authorized recovery action;
neither Firebase nor Django can recover a usable credential that was never present.
The two original Google identities retain their existing Firebase UIDs.

Hosted writes were restored and verified (invalid preflight 400; health 200). The
local ignored `.env` now targets `leaseguard_deployment`. Original writers must
remain stopped or be reconfigured to the canonical database/backend before reuse;
independent writes to the archived original would diverge. Teammates retain their
existing access; no network entry or credential was removed or rotated.

Post-cutover review hardening now uses canonical Extended JSON for fingerprints
and private plans/manifests, distinguishing equal-valued BSON int32/int64 records.
Human summaries remain ordinary JSON. Existing identity-alias audit hash strings
retain their original encoding so they are never rewritten; current full-record,
schema and approval fingerprints use the strict format. A new read-only live
repeat plan under `stage4a-cutover/strict-repeat/` still has zero inserts/conflicts.
This format change does not rerun the completed migration or retroactively change
its recorded approved digest. Any future migration needs a newly generated review.
