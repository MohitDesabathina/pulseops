#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/.runtime/node/bin:$PATH" npm_config_cache="$PWD/.runtime/cache/npm" npm_config_offline=true SUITE="$1"
node_modules/.bin/tsc -p tsconfig.server.json
npm run build
npm test
