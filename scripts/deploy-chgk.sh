#!/usr/bin/env bash
# Deploy ONLY the standalone ChGK player and its legacy hash redirect.
# Does not rebuild Todolnik, overwrite its bundles, or run rsync --delete.
# Usage: bash scripts/deploy-chgk.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER_USER="${DEPLOY_SERVER_USER:-romka}"
SERVER_HOST="${DEPLOY_SERVER_HOST:-46.243.6.135}"
SERVER_PATH="${DEPLOY_SERVER_PATH:-/var/www/todolnik}"
TARGET="${SERVER_USER}@${SERVER_HOST}"

test -f "$REPO_ROOT/public/chgk_new.html"
test -f "$REPO_ROOT/public/chgk-redirect.js"

echo "Checking $TARGET:$SERVER_PATH ..."
ssh -T "$TARGET" "test -f '$SERVER_PATH/index.html' && test -w '$SERVER_PATH/index.html' && test -w '$SERVER_PATH'"

echo "Uploading the two ChGK files (without deleting anything) ..."
rsync -avz \
  "$REPO_ROOT/public/chgk_new.html" \
  "$REPO_ROOT/public/chgk-redirect.js" \
  "$TARGET:$SERVER_PATH/"

echo "Adding a script tag to the currently deployed index.html ..."
ssh -T "$TARGET" python3 - "$SERVER_PATH/index.html" <<'PY'
from datetime import datetime, timezone
from pathlib import Path
import os
import shutil
import sys

index_path = Path(sys.argv[1])
html = index_path.read_text(encoding="utf-8")
tag = '<script src="/chgk-redirect.js"></script>'
if tag in html:
    print("Redirect script already linked; nothing to patch.")
else:
    closing = "</head>"
    if closing not in html:
        raise SystemExit("Could not find </head>; leaving deployed index.html unchanged.")
    backup = index_path.with_name(
        ".index.html.pre-chgk-" + datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S") + ".bak"
    )
    shutil.copy2(index_path, backup)
    updated = html.replace(closing, f"    {tag}\n  {closing}", 1)
    staged = index_path.with_name(".index.html.chgk-staged")
    staged.write_text(updated, encoding="utf-8")
    os.chmod(staged, index_path.stat().st_mode & 0o777)
    os.replace(staged, index_path)
    print(f"Redirect added. Backup: {backup}")

print("ChGK files deployed.")
PY

echo "Done. Verify: https://todolnik.com/#chgk"
