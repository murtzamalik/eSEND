# Backup & restore

- Daily PostgreSQL dumps + object storage versioning (UK region).
- Target: RPO ≤ 24h, RTO ≤ 8h (NFR-OPS-02).
- Quarterly restore drill on staging with synthetic data only.
- Record drill date, duration, and checksum verification of restored plan originals.
