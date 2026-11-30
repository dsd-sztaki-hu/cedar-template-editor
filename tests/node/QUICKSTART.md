# ARP Dataverse upgrade test: quick steps

Run every command in the `cedar-template-editor` folder. Details: [README.md](README.md).

## Setup (once)

```sh
node -v           # use at least Node 18+
nvm use 22        # if node -v did not return at least v18                 
cp tests/node/.env.example tests/node/.env
# edit tests/node/.env: set CEDAR_API_KEY (the API Key of the CEDAR Admin) and CEDAR_DOMAIN
```

## Dev upgrade

1. Dry-run:
   ```sh
   NODE_TLS_REJECT_UNAUTHORIZED=0 npm run arp-upgrade:dry-run
   ```
2. Check that `tests/node/work/<timestamp>/report.txt` ends with `All checks passed`. That means, on an in-memory copy of the folder (CEDAR itself is only read):
   - **Start:** every resource is a draft or published as 6.9.0, every template has a `schema:identifier`, and `Versions/Public/Dataverse/<version>` does not exist yet.
   - **Run:** the UI's upgrade code ran through every version without stopping, the ARP template check accepted every changed template, and Preview wrote nothing.
   - **Fields:** every template keeps all its ARP fields, gains every new official field and has no unexpected ones. Field order and term URIs are correct.
   - **Values:** a value ARP changed itself keeps the ARP value, every other value takes the newest official one. Value lists keep all ARP values and gain the new official ones.
   - **Citation languages:** exactly the 422 ISO 639-2 values, in every version (6.9.0 too).
   - **Expected changes:** 6.10.1 changes nothing (no `review` template is made), 6.11 adds the new geospatial fields (no `rubric` template is made), and 6.12.1 adds "Translator" to citation `contributorType`.
   - **Resources:** new fields are embedded, with no standalone field resources. Each new element has one standalone resource in `elements/`.
   - **Result:** `Public/Dataverse` is published as 6.12.1. 6.9.0, 6.10.1 and 6.11.0 are archived under `Versions`. The archived 6.9.0 equals the old drafts apart from the removed languages.

   A failed check is a `FAIL ...` line in the report.

   **Reading the work folder** `tests/node/work/<timestamp>/`, in this order:
   1. `report.txt`: the console output. Look for `FAIL` lines and the last line. `Read <n> resources` and the `Preview` lines should name each template once. A block listed twice means the folder holds two copies of a template.
   2. `preview.json`: what changes, per version and block:
      - `applied`: official changes made, e.g. `{"kind": "addedField", "name": "geographicReferenceSystemInfo"}`
      - `keptArp`: official changes skipped because ARP changed that value itself
      - `reportOnly`: official changes never applied automatically (removed fields, changed types). **Decide these by hand.**
      - `missingTemplates`: official blocks with no ARP template (none is made)
   3. `results/<version>/`: the templates of each version. Compare `results/6.12.1/<template>/` with `source/` (the folder as read) to see the full change, e.g. with `diff -r` or a JSON diff tool.
   4. `official/<tag>/`: the official TSVs used. `diff official/v6.9/citation.tsv official/v6.12.1/citation.tsv` shows what Dataverse changed. Each change should show up in `preview.json`.
   5. `expected-home/` and `layout.json`: the expected home folder after the upgrade (published folder and `Versions/`), which the post-check compares against.
3. CEDAR UI, logged in as **CEDAR Admin**: `Dataverse` folder menu → **ARP Upgrade to Dataverse versions**
   - Current version: `6.9.0`
   - Targets: `6.10.1`, `6.11`, `6.12.1`
   - **Preview** → **Run**
4. Post-check:
   ```sh
   npm run arp-upgrade:post-check -- --against tests/node/work/<timestamp>
   ```
   Expected result: `Live CEDAR matches the dry-run`.
