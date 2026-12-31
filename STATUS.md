# Development notes

GitHub records December 30, 2026 (UTC) as the creation date of this repository. Earlier commit dates include reconstructed milestones and cannot establish the original development timeline. For example, the [version of SPEC.md recorded on 2025-01-25](https://github.com/MohitDesabathina/pulseops/blob/261071181f05ae9d67ba1db1123322f3a845c329/SPEC.md) contains a reference to 2026-12-29.

Earlier work logs refer to “Agent 2.” The [documentation change](https://github.com/MohitDesabathina/pulseops/commit/8d932f7962a50db6e69ccc1374eac776fec744f9) preserves the original wording in its diff. That label does not identify the author of individual code changes.

OpenAI Codex assisted with documentation and CI configuration. See the [workflow](.github/workflows/ci.yml) for the checks it runs and [GitHub Actions](https://github.com/MohitDesabathina/pulseops/actions/workflows/ci.yml) for results by commit. The [benchmark notes](BENCHMARK.md) describe the available measurements.

## Historical log

The entries below retain the original build notes. Pending tasks, local paths and packaging results reflect those runs. Some referenced files are outside this repository. Follow the [README](README.md) for current instructions.

# IMPLEMENTING | New app, portfolio inspected. Next verify native artifacts and runtime.
npm test SUITE=full 5 passed 3.748s. First Grafana timeout, fixed fresh startup wait, WAL and org provisioning. React root typing fixed. node probe.mjs exit 0 dashboard, Prometheus samples, fault and recovery. Inspected screenshots. npm audit zero findings. Next offline release.
Release 6a36205 setup exit 1 Get-FileHash unavailable in child PowerShell. Switched to streaming .NET SHA256. Next repeat release.
 
## VERIFYING | independent audit pending
pwsh -File release.ps1 exit 0 .release/763f9b7. Offline setup 73.242s fast 10.793s 4 passed 1 skipped full 10.340s 5 passed launcher 108.976s. All exit 0. Verified Grafana dashboard via API, actual Prometheus samples, fault activation, recovery, incident persisted across launcher restart. node ../../.tools-reverse/keyboard33.cjs exit 0 four focus checks and HTTP 503 injection. .release/invalid setup.bat offline rejected both missing and modified archive.
Audit source-1.zip SHA256 479A1496CB5281ABDA9C475513127529ADF65591CD13F219FB667D288E9AB88F identical second ZIP. Before/after SHA256 608B0B6561FD48C1E3FC39216C99D09F43A826A5337AE19219DB193D588A5BD1. Only STATUS appended since. Check first online setup, child cleanup, clock skew, alarms and Mac separately.
The original ZIPs and TRANSFER.sha256 predate these changes.
