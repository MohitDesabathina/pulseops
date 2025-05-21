# SQLite state query
Windows 11 Intel i5-12500T, Node 24.22.3. SUITE=full npm test seeds 43,200 checks in memory for a single service (one day). 20 warmups then 500 five-minute window queries computing both burn rates and history. Nearest-rank p50 0.2493 ms, p95 0.5623 ms and p99 1.5097 ms. Raw milliseconds in evidence/bench.json. Excludes disk writes, HTTP and rendering.
