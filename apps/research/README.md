# Research

Open /research/ through the blog or run this directory on its own.

```sh
docker build -t research .
docker run -d --name research -p 127.0.0.1:8080:3000 -v research-data:/data research
docker exec research cat /data/owner-key
```

The standalone URL is http://localhost:8080/research/. For the blog, follow
the [Compose instructions](../../README.md#research-at-research). Use the same
Compose project name when upgrading to keep the volume. Publish only via HTTPS.
Set RESEARCH_PASSWORD to a strong private value or keep the generated key.
A fresh login is required after restarting the service. Readers see the catalog
and original links. Updates and saved files require an owner session.

## What gets collected

* Papers come first. Two arXiv queries look for agent payments, digital
  identity, authority and governance, and for TraceLens work on cognition,
  understanding, tutoring, reliance, independent judgment and transfer.
  Title and abstract rules remove some false matches. The paper date is
  the arXiv version timestamp. A withdrawn version flagged by the source
  gets a notice, never a fallback to an unrelated or older file.
* Group publications track TUM HCTL, LMU Medieninformatik, ETH DISCO and EPFL
  ML4ED and DEDIS. The ML4ED and DEDIS collectors also check EPFL's record
  metadata for a public PDF. Records without an available file remain visible.
  The worker rechecks missing EPFL links after a week, and retries failed
  lookups or downloads at the next update.
* News tracks TUM HCTL and Blockchain Research Cluster, LMU/TUM MCML,
  FAUstairs, ETH SRI and EPFL ML4ED and C4DT. General labs use topic filters.
  The sources panel shows the actual links, check times and errors.
  Edit catalog, QUERIES and RULES in sources.py to change coverage.
  These public lists may lag, omit older posts or change structure.
  The service has no paywall bypass or subscription credentials.

## Incremental behavior

One process owns the mounted directory. Keep one replica. Initial startup
immediately checks the last seven days of arXiv revisions. Group lists use
the current and previous calendar year where available, plus undated listings.
The first observation is tracked separately from a lab's publication date.
Later checks compare visible group items by source plus stable card ID or
normalized title. New records and changes are committed without deleting older
ones. A renamed item without a stable ID may appear as another record.

Automatic runs use 18:00 Europe/Berlin, adjustable with RESEARCH_HOUR (0–23).
A persisted calendar slot prevents duplicate scheduled runs across restarts.
Starting after downtime catches up from the last successful source checks.
Manual runs use the same lock and worker. If a scheduled run is due while a
manual one is running it waits for the worker. GET /research/health reports
activity, file count and the latest run. A partial run reports source failures
and keeps healthy feeds available.

Each arXiv query paginates by descending revision time through the prior
successful checkpoint plus five days of overlap for late indexing, bounded by
the initial lookback. The run start is the upper bound. Failed or incomplete
source reads leave that checkpoint untouched. A paper revision is keyed by
source and arXiv version. Temporary file errors do not hold up the index.
Only missing PDFs are downloaded. The worker checks PDF headers and EOF, caps
files at 64 MiB, then atomically renames them to /data/pdf/<sha256>.pdf.
Identical bytes share storage. Lost or size-mismatched files are queued again.
Monitor free space. There is no automatic deletion.

Back up the entire /data directory with the service stopped, including
research.sqlite, pdf/ and the generated owner-key if present. Treat the backup
as private. Removing the Compose volume deletes the collection.

## Local verification

From this directory with Python 3.12 and a virtual environment:

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
RESEARCH_DATA=/tmp/research-test PORT=8080 python server.py
```

The unit tests use controlled responses. The server command performs a real
network sync. Inspect the sources list after it completes. Trigger a second run
using the update button. If the sources have not changed there should be zero
new entries, zero changes and no rewritten PDF files. Compare a downloaded
file against the digest in SQLite. Public readers should receive HTTP 401 on
the file endpoint. Test name searches, both topics and both group views.
