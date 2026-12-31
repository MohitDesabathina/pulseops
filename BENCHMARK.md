# Repeated state reads

The populated-state test in [core.test.ts](test/core.test.ts) inserts 43,200 checks for one service into in-memory SQLite, spaced two seconds apart. It makes 20 warm-up calls, then times 500 calls to `Store.state` at the same synthetic timestamp. Each result must include 150 checks in the five-minute window.

The current implementation checks SQLite change counters and reuses cached aggregates while the window is valid. It still copies the recent history. This workload measures repeated reads with no intervening writes. It excludes disk persistence, HTTP, rendering and window recomputation on a cache miss.

| Run | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: |
| Earlier local summary | 0.2493 | 0.5623 | 1.5097 |
| [New local observations](docs/bench.json) | 0.0460 | 0.0671 | 0.1222 |

Both reports used Windows 11, an Intel Core i5-12500T and Node 24.22.3. The new run used Windows build 26300 with 12 logical processors and 16,845,889,536 bytes of memory. The earlier raw file `evidence/bench.json` is unavailable. Differences between individual runs do not establish a speedup.

## Reproduce

After setup, run `verify.bat full` on Windows. To run just the Node suite with Node 24 from the project root in PowerShell, use these commands.

```powershell
New-Item -ItemType Directory -Force .runtime | Out-Null
$env:SUITE = 'full'
node --test "test/*.test.ts"
```

The test writes `.runtime/bench.json` in milliseconds. Sort the 500 numbers and take the 250th, 475th and 495th values for nearest-rank p50, p95 and p99. The committed JSON contains only the timings from the new Node suite run.
