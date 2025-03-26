#!/bin/sh
set -eu
cd "$(dirname "$0")"
exec .runtime/node/bin/node src/app.ts
