#!/usr/bin/env bash
# Fails if this branch changed a file that belongs to another branch.
# Usage: bash scripts/check-owners.sh [branch] [base]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
branch="${1:-$(git rev-parse --abbrev-ref HEAD)}"
base="${2:-origin/main}"
case "$branch" in
  branch1|branch2|branch3) ;;
  *) echo "STOP: '$branch' is not branch1, branch2 or branch3."; exit 1 ;;
esac

owner_of() {
  local file="$1" path who owner=""
  while read -r path who _; do
    case "$path" in ''|'#'*) continue ;; esac
    if [ "$path" = "/" ] || [ "$file" = "$path" ] || { [ "${path%/}" != "$path" ] && [ "${file#"$path"}" != "$file" ]; }; then
      owner="${who%$'\r'}"
    fi
  done < .github/owners.txt
  echo "$owner"
}

files="$({ git -c core.quotepath=off diff --name-only --no-renames "$base...HEAD"
           git -c core.quotepath=off diff --name-only --no-renames HEAD
           git -c core.quotepath=off ls-files --others --exclude-standard; } | sort -u)"
bad=0
while IFS= read -r file; do
  [ -z "$file" ] && continue
  owner="$(owner_of "$file")"
  if [ "$owner" != "$branch" ]; then
    echo "NOT YOURS: $file belongs to $owner"
    bad=1
  fi
done <<< "$files"
if [ "$bad" = 1 ]; then
  echo "STOP: undo those changes and write a REQUEST in docs/handoffs/$branch.md."
  exit 1
fi
echo "OK: $branch changed only its own files."
