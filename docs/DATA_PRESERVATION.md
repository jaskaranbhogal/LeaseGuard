# Stage 3B data preservation and cutover

## Current status

Original database **leaseguard** was identified from existing configuration and a read-only cluster inventory, not assumed. Destination is **leaseguard_deployment** in the same existing Atlas cluster. Neither live database has been migrated, reset, replaced or deleted. Shared networking and deployment credentials were not changed.

Private snapshot BSON backups of both databases are under ignored `secrets/data-preservation/stage3b-initial/`. Directories are restricted; backup and manifest files are mode 0600. Manifests include collection counts, SHA-256 checksums and index definitions. Backups include all BSON types, IDs, password hashes, UID mappings, embedded photo references/histories and original timestamps. Do not upload this folder or private plans to GitHub. Copy it to an encrypted owner-controlled backup before cutover.

Both backups restored into new isolated databases `leaseguard_validation_src_261201` and `leaseguard_validation_dst_261201`. Document fingerprints matched exactly. Original/deployment collections and index definitions were retained. Isolated validation detected the same identity conflict as the live read-only plan; live writes are blocked.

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

Eight synthetic safety tests cover BSON/ID/hash preservation, repeatability, destination protection, identity/email collisions, foreign keys, temporary records, actual partial uniqueness and unknown collections. Both real backup restores and isolated-copy dry runs were also performed. Conflict refusal is a successful safety check; it is not a successful migration.

## Required owner decision and cutover procedure

1. Review the private duplicate-identity details and approve a precise canonical-account/reference mapping. Resolving this conflict is not included in a generic approval to insert records.
2. Implement and validate only the approved mapping on isolated copies, preserving hosted records and keeping an audit of any remapped identifiers. Recheck legacy password/provider preservation.
3. Arrange a short write pause on **both** applications; stop background mutation tasks and coordinate teammates. Do not rely on a UI banner alone.
4. Take fresh consistent backups and verify source/target schema and plan fingerprints. Obtain owner approval for the exact final counts and plan digest.
5. Apply the reviewed insert-only plan in one majority-write transaction while writes remain paused. Any error aborts the transaction.
6. Verify original and hosted accounts, role-scoped records, existing UID login/linking, private image references and historical decisions before resuming writes. Keep the original database intact.

Before commit, aborting the transaction is rollback. After commit, do not blindly restore an old database over newer writes. Keep writes paused, preserve a post-cutover snapshot, and restore backups to another isolated database for recovery. Any removal of inserted records or replacement of the live database requires a separately reviewed recovery plan and owner approval. There is no automatic destructive rollback command.
