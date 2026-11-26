# Spikes

Referenz-Skripte aus Phase 0. Nicht Teil des Builds.

## pglite-rls-spike.mjs
Beweist, dass PGlite (PostgreSQL 17 als WASM) für die Sicherheitstests ohne Docker ausreicht:
Rollen, `SET ROLE`, Row Level Security mit `FORCE`, `set_config(..., true)` als Transaktionskontext,
`WITH CHECK` gegen gefälschte `owner_id`, Revisionsprüfung, idempotenter Insert, Zeitzonen-Datenbank.

Ausführen:
```
mkdir -p /tmp/spike && cd /tmp/spike && npm init -y && npm i @electric-sql/pglite@0.3
cp <repo>/spikes/pglite-rls-spike.mjs . && node pglite-rls-spike.mjs
```
Erwartung: 12 × PASS. Befunde: `current_setting(..., true)` liefert `''` statt `NULL` → `NULLIF` in Policies;
`query()` akzeptiert nur ein Statement → Migrationen über `exec()`.
