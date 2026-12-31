# PulseOps

Inject a timeout or an error into a local HTTP service and follow the incident from the first failed probe to recovery. TypeScript records observations in SQLite and exposes metrics to Prometheus and Grafana.

[Implementation](src/store.ts) · [Tests](test/diagnostics.test.ts) · [Architecture](ARCHITECTURE.md) · [Benchmark](BENCHMARK.md)

## Local setup

Windows x64. setup.bat downloads and verifies local Node 24.22.3, Prometheus 3.17.0 and Grafana OSS 13.4.1, then installs locked npm packages. Native archives total about 658 MB. Allow several GB for unpacking. For cached setup copy .runtime/cache to a fresh folder on the same platform and run setup.bat offline. Mac Intel and arm64 counterparts sh setup.sh, sh run.sh and sh verify.sh fast or full. Mac not runtime-verified.

run.bat prints the PulseOps loopback URL. Stop with Ctrl+C. Use Demo response to inject an HTTP 503 or timeout, then select Normal. Health recovers on the next good check. The burn alert clears later as failures age out. Dashboard links are local. First Grafana launch can take several minutes. Use only on a trusted workstation. Anyone on it can see synthetic metrics and operate fault controls.

verify.bat fast checks TypeScript and runs unit tests. Full adds a populated query benchmark. Run the bundled node on probe.mjs for native dashboard, incident, restart and screenshot checks. Use pwsh -File release.ps1 from the repository for full offline release verification with Edge.

## Service checks and error budgets
The console shows observed checks over the latest five minutes. Whole failure allowance is floor(check count / 100). No time-based uptime projection. A stale sample suppresses firing and retains unresolved incident evidence. Export reflects filtered incident rows. To recheck Windows transfer use the bundled Node with SUITE=full and --test test/*.test.ts and run probe.mjs separately. Use the original setup for a fully pinned developer environment.

## Project history

Some Git dates represent reconstructed portfolio milestones and may differ from actual development dates. [Development notes](STATUS.md) record local checks and limitations.
