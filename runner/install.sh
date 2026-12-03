#!/usr/bin/env bash
# Docker·cloudflared 가 있는 서버에 실습 코드 실행기를 설치·갱신한다. 로컬(이 저장소)에서 실행:
#   HOST=<ssh 호스트> RUNNER_SECRET=... ./runner/install.sh   (처음, 또는 비밀을 바꿀 때)
#   HOST=<ssh 호스트> ./runner/install.sh                     (코드·이미지만 갱신)
# 이름은 site.config.json 에서: 서비스 <id>-runner, 이미지 <id>-c-runner, 공개 주소 = runnerUrl 의 호스트.
# 하는 일: 이미지 빌드 → /opt/<id>-runner 에 서버 복사 → (비밀이 주어지면) /etc/<id>-runner.env(600)
#          → systemd 재시작 → Tunnel ingress·DNS 에 공개 주소가 없으면 추가(백업 후 검증)
# 같은 비밀을 Worker 에도: (cd worker && npx wrangler secret put RUNNER_SECRET)
set -euo pipefail
: "${HOST:?HOST=<ssh 호스트> 를 지정하세요}"
here="$(cd "$(dirname "$0")" && pwd)"
cfg="$here/../site.config.json"
ID=$(node -p "require('$cfg').id")
HOST_PUBLIC=$(node -p "new URL(require('$cfg').runnerUrl).host")
NAME="$ID-runner"
IMAGE="$ID-c-runner"
PORT="${PORT:-8087}"
REMOTE_USER="${REMOTE_USER:-ubuntu}"

tmp="$(mktemp -d)"
sed -e "s/@NAME@/$NAME/g" -e "s/@PORT@/$PORT/g" -e "s/@HOST_PUBLIC@/$HOST_PUBLIC/g" -e "s/@USER@/$REMOTE_USER/g" -e "s/@IMAGE@/$IMAGE/g" \
  "$here/study-runner.service.in" > "$tmp/$NAME.service"

ssh "$HOST" "rm -rf /tmp/$NAME-src && mkdir -p /tmp/$NAME-src"
scp -q "$here/Dockerfile" "$here/run.sh" "$here/server.mjs" "$tmp/$NAME.service" "$HOST:/tmp/$NAME-src/"
rm -rf "$tmp"
if [ -n "${RUNNER_SECRET:-}" ]; then
  printf 'RUNNER_SECRET=%s\nPORT=%s\n' "$RUNNER_SECRET" "$PORT" | ssh "$HOST" "umask 077; cat > /tmp/$NAME.env"
fi

ssh "$HOST" NAME="$NAME" IMAGE="$IMAGE" HOST_PUBLIC="$HOST_PUBLIC" PORT="$PORT" REMOTE_USER="$REMOTE_USER" 'bash -s' <<'REMOTE'
set -euo pipefail
cd "/tmp/$NAME-src"
docker build -q -t "$IMAGE" . >/dev/null
sudo install -d -o "$REMOTE_USER" -g docker "/opt/$NAME" "/var/lib/$NAME"
sudo install -m 644 -o "$REMOTE_USER" -g docker server.mjs "/opt/$NAME/server.mjs"
sudo install -m 644 "$NAME.service" "/etc/systemd/system/$NAME.service"
if [ -f "/tmp/$NAME.env" ]; then sudo install -m 600 -o root -g root "/tmp/$NAME.env" "/etc/$NAME.env"; rm -f "/tmp/$NAME.env"; fi
rm -rf "/tmp/$NAME-src"
sudo systemctl daemon-reload
sudo systemctl enable --now "$NAME.service"
sudo systemctl restart "$NAME.service"
sleep 1
curl -fsS "http://127.0.0.1:$PORT/health" && echo

CFG=/etc/cloudflared/config.yml
if ! sudo grep -q "hostname: $HOST_PUBLIC" "$CFG"; then
  sudo cp "$CFG" "$CFG.bak-$(date +%Y%m%d%H%M%S)"
  sudo awk -v h="$HOST_PUBLIC" -v p="$PORT" '
    /^  - service: http_status:404/ && !done { print "  - hostname: " h; print "    service: http://127.0.0.1:" p; done=1 }
    { print }' "$CFG" | sudo tee "$CFG.new" >/dev/null
  sudo cloudflared tunnel --config "$CFG.new" ingress validate
  sudo mv "$CFG.new" "$CFG"
  sudo systemctl restart cloudflared
  TUNNEL=$(sudo awk '/^tunnel:/{print $2}' "$CFG")
  cloudflared tunnel route dns "$TUNNEL" "$HOST_PUBLIC" || true
  echo "ingress·DNS 추가: $HOST_PUBLIC → 127.0.0.1:$PORT"
else
  echo "ingress 이미 있음: $HOST_PUBLIC"
fi
REMOTE
