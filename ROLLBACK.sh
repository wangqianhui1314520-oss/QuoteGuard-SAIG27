#!/usr/bin/env bash
# Operates exclusively on the verification fixture, never on the working database.
set -eu
cd -- "$(dirname -- "$0")"
base=verification/original.json
test "$(sha256sum "$base"|cut -d' ' -f1)" = "$(cat verification/original.sha256)"
test ! -L verification/restored.json
test -f verification/restored.json
cmp -s verification/modified.json verification/restored.json || cmp -s "$base" verification/restored.json
cp -- "$base" verification/restored.json
cmp -s "$base" verification/restored.json
node scripts/check.mjs verification/restored.json
