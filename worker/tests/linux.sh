#!/usr/bin/env bash
# The worker's tests on the server's system (Ubuntu 24.04, 900 MB, no root), where the closed box is real. Needs Docker.
# Run: bash worker/tests/linux.sh [pytest arguments, or --build to only make the image]
set -euo pipefail
cd "$(dirname "$0")/../.."
analyser="${ANALYSER_DIR:-../Analyser}" image=statementsense-worker-test
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir "$work/Analyser" "$work/app"
# Only what is in git, with today's changes: never real statements or keys
(cd "$analyser" && git ls-files -z --cached --others --exclude-standard analyser requirements.txt tests/hard_statement.py | tar --null -cf - -T -) | tar -xf - -C "$work/Analyser"
git ls-files -z --cached --others --exclude-standard worker contracts secure | tar --null -cf - -T - | tar -xf - -C "$work/app"
cat > "$work/Dockerfile" <<'D'
FROM mcr.microsoft.com/playwright/python:v1.49.1-noble
COPY --from=node:24-slim /usr/local/bin/node /usr/local/bin/node
COPY Analyser/requirements.txt /r/a.txt
COPY app/worker/requirements.txt /r/w.txt
RUN apt-get update -qq && apt-get install -qqy python3-venv >/dev/null && python3 -m venv /opt/venv && /opt/venv/bin/pip install -q -r /r/a.txt -r /r/w.txt
COPY . /opt/ss
ENV ANALYSER_DIR=/opt/ss/Analyser PYTHONDONTWRITEBYTECODE=1
WORKDIR /opt/ss/app/worker
USER pwuser
D
docker build -q -t "$image" "$work" >/dev/null
[ "${1:-}" = --build ] && exit
MSYS_NO_PATHCONV=1 docker run --rm --init --memory 900m --memory-swap 1900m --pids-limit 200 "$image" /opt/venv/bin/python -m pytest -q -p no:cacheprovider "${@:-tests}"
