#!/usr/bin/env bash

# Compiles and signs the seeded compositions for a bake, in the web container:
#
#   compile-compositions.sh <content dir> <out> <url>
#
# The sources are <content dir>/compositions/*.composition. Each one goes to
# the compile route of the running Nuxt app at <url>, which checks it against
# the site (its components, tokens and icons) and signs it with the
# environment's key (`blokkli composition compile`, src/cli). Warnings fail
# too. <out> gets the signed values by name, for blokkli-playground:seed
# --compositions. Without sources nothing is written.

set -euo pipefail

content="$1"
out="$2"
url="$3"

shopt -s nullglob
sources=("$content"/compositions/*.composition)
[ ${#sources[@]} -gt 0 ] || exit 0

# Right after `ddev nuxt restart` the app takes a moment: Nuxt's dev server
# answers 503 until it's ready. Any other answer will do.
for _ in $(seq 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url" || true)
  [ "$code" != 000 ] && [ "$code" != 503 ] && break
  sleep 1
done

cd /var/www/html
bun run --silent blokkli composition compile --strict --url "$url" --out "$out" "${sources[@]}"
