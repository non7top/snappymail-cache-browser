#!/usr/bin/env bash
# End-to-end test of the plugin against SnappyMail 3.3.3 and a throwaway Dovecot.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
export WORK=${WORK:-/tmp/snappymail-cache-browser-test}
DOCKER_UID=$(id -u) DOCKER_GID=$(id -g)
export DOCKER_UID DOCKER_GID
compose() { docker compose -f "$here/compose.yml" "$@"; }
cleanup() { compose logs --no-color dovecot > "$WORK/dovecot.log" 2>&1 || true; compose down -v >/dev/null 2>&1 || true; rm -rf "$WORK/snappymail"; }
trap cleanup EXIT

mkdir -p "$WORK/snappymail" "$WORK/shots"
curl -sSfLo "$WORK/sm.tgz" https://github.com/the-djmaze/snappymail/releases/download/v3.3.3/snappymail-3.3.3.tar.gz
echo "fc94480050e3d8a4dea4911561444a09ca881f17a46e527fa75ff830217ab88d  $WORK/sm.tgz" | sha256sum -c --quiet
tar xzf "$WORK/sm.tgz" -C "$WORK/snappymail"
rm "$WORK/sm.tgz"

compose up -d web dovecot
sleep 3
curl_in() { compose exec -T web curl -s -o /dev/null http://127.0.0.1:8000/; }
curl_in
D="$WORK/snappymail/data/_data_/_default_"
cat > "$D/domains/default.json" <<'EOF'
{"IMAP":{"host":"dovecot","port":993,"type":1,"shortLogin":false,"sasl":["PLAIN","LOGIN"],"ssl":{"verify_peer":false,"verify_peer_name":false,"allow_self_signed":true}},
"SMTP":{"host":"dovecot","port":25,"type":0,"useAuth":false,"ssl":{"verify_peer":false}},
"Sieve":{"host":"dovecot","port":4190,"type":0,"enabled":false,"ssl":{"verify_peer":false}},"whiteList":""}
EOF
mkdir -p "$D/plugins"
cp -r "$here/../cache-browser" "$D/plugins/"
sed -i '/^\[plugins\]/,/^\[/{s/^enable = .*/enable = On/;s/^enabled_list = .*/enabled_list = "cache-browser"/}' "$D/configs/application.ini"

compose run --rm seed
timeout 180 docker compose -f "$here/compose.yml" run --rm -T browser first
