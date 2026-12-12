# Security

Do not include secrets, complete production snapshots or personal feedback in a
public issue. Report vulnerabilities privately to the repository maintainer using
GitHub's private vulnerability reporting when enabled; otherwise request a private
contact channel without publishing exploit details or sensitive data.

Keep `.local/`, `.dev.vars` and database backups private. The collector
credential (`COLLECTOR_INGEST_TOKEN`) is only for the instance owner's trusted
collector pushing price snapshots, not for arbitrary public submissions.
Rotate any credential that has been published, including in Git history.

Only files assembled by the public export workflow are intended for first
publication from a pre-existing private working tree. See `public-docs/release.md`.
