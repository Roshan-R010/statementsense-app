#!/usr/bin/env bash
# Tries the worker's parts on this server with an invented statement, before it is started. Needs no keys, changes nothing.
set -euo pipefail
cd /  # the worker's user cannot read the folder this is started from
base=/opt/statementsense lock=/var/lib/statementsense/heavy.lock
as_worker() { sudo -u ssworker env HOME=/var/lib/statementsense/home PYTHONDONTWRITEBYTECODE=1 "$@"; }

hold='import sys, time
sys.path.insert(0, sys.argv[1])
import importlib
t = importlib.import_module(sys.argv[2])
ok = t.take(t.open_lock(sys.argv[3]))
print("got" if ok else "busy", flush=True)
time.sleep(float(sys.argv[4]))'
bot_side() { "$base/venv/bin/python" -c "$hold" "$base/Analyser" analyser.frontends.turn "$lock" "$1"; }
worker_side() { as_worker "$base/venv/bin/python" -c "$hold" "$base/app/worker" cloud_worker.turn "$lock" "$1"; }

echo "1/4 Taking turns (the bot must be allowed to finish first)"
bot_side 9 > /dev/null & sleep 5; [ "$(worker_side 0)" = busy ]; wait
worker_side 9 > /dev/null & sleep 5; [ "$(bot_side 0)" = busy ]; wait
[ "$(worker_side 0)" = got ]
echo "    ok: both wait for each other"

echo "2/4 The worker cannot see the bot"
if as_worker ls /home/ubuntu/Analyser >/dev/null 2>&1; then echo "STOP: it can read the bot's folder"; exit 1; fi
echo "    ok"

echo "3/4 The box around strangers' files (no internet, no other folder)"
as_worker env PYTHONPATH="$base/app/worker" "$base/venv/bin/python" -m cloud_worker.closed

echo "4/4 A report from an invented statement, inside the memory limit"
sudo systemd-run --quiet --expand-environment=no --wait --pipe --collect -p User=ssworker -p MemoryMax=900M -p MemorySwapMax=1G -p MemoryAccounting=yes \
  -p PrivateTmp=yes -p ProtectHome=yes -p ProtectSystem=strict -p NoNewPrivileges=yes -p Nice=10 \
  -E HOME=/tmp -E PYTHONDONTWRITEBYTECODE=1 -E PLAYWRIGHT_BROWSERS_PATH="$base/browsers" -E ANALYSER_DIR="$base/Analyser" \
  -E PYTHONPATH="$base/Analyser:$base/app/worker" bash -c '
    set -e; mkdir /tmp/job; cd /tmp/job
    '"$base"'/venv/bin/python '"$base"'/app/secure/tests/make_files.py /tmp/job http://127.0.0.1:9/spy
    echo "[{\"id\":\"1\",\"path\":\"good.pdf\",\"name\":\"good.pdf\",\"password\":\"\"}]" | '"$base"'/venv/bin/python -m cloud_worker.read_one /tmp/job
    '"$base"'/venv/bin/python -c "import json; r = json.load(open(\"result.json\")); assert r[\"status\"] == \"ready\" and r[\"moneyIn\"] == 475000, r[\"status\"]"
    head -c 5 report.pdf | grep -q "%PDF-"
    echo "    ok: report made, most memory used: $(( $(cat /sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.peak) / 1048576 )) MB of 900"'
echo "ALL GOOD. Bot: $(systemctl is-active analyser-bot)"
