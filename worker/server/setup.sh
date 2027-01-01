#!/usr/bin/env bash
# Puts the worker on the Telegram bot's server, or updates it. Run as ubuntu: bash worker/server/setup.sh
# It does not start the worker, and never changes the bot: from its folder it only fetches the newest code from GitHub.
set -euo pipefail
[ "$(id -un)" = ubuntu ] || { echo "STOP: run this as ubuntu, without sudo."; exit 1; }
base=/opt/statementsense bot=/home/ubuntu/Analyser state=/var/lib/statementsense
want="$(tr -d '[:space:]' < "$base/app/worker/ANALYSER_COMMIT")"

echo "1/5 Its own user and folders"
id ssworker >/dev/null 2>&1 || sudo useradd --system --home-dir "$state/home" --shell /usr/sbin/nologin ssworker
sudo install -d -m 755 "$state" /etc/statementsense
sudo install -d -o ssworker -g ssworker -m 700 "$state/home"
# The bot writes its numbers here, the worker reads them, nobody else can
sudo install -d -o ubuntu -g ssworker -m 2750 "$state/bot"
[ -e "$state/heavy.lock" ] || sudo install -m 644 /dev/null "$state/heavy.lock"

echo "2/5 Its own copy of Analyser, at the tested version"
git -C "$bot" fetch -q origin
[ -d "$base/Analyser" ] || git clone -q --no-hardlinks --no-checkout "$bot" "$base/Analyser"
git -C "$base/Analyser" fetch -q "$bot" "+refs/remotes/origin/*:refs/remotes/bot/*"
git -C "$base/Analyser" checkout -q --detach "$want"

echo "3/5 Python packages (a few minutes the first time)"
[ -d "$base/venv" ] || python3 -m venv "$base/venv"
"$base/venv/bin/pip" install -q --disable-pip-version-check -r "$base/Analyser/requirements.txt" -r "$base/app/worker/requirements.txt"

echo "4/5 The browser that prints the PDF"
PLAYWRIGHT_BROWSERS_PATH="$base/browsers" "$base/venv/bin/playwright" install chromium >/dev/null
chmod -R a+rX "$base"

echo "5/5 The service (not started)"
sudo install -m 644 "$base/app/worker/server/statementsense-worker.service" /etc/systemd/system/
sudo systemctl daemon-reload
echo "DONE. Bot: $(systemctl is-active analyser-bot). Next: bash $base/app/worker/server/check.sh"
