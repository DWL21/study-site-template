#!/bin/bash
# 컨테이너 안: /work/src 의 main.c 를 컴파일하고, /work/cases/N 마다 src 복사본에서 실행한다.
#   /work/cases/N/stdin, /work/cases/N/args(한 줄에 인자 하나)
#   결과: /work/compile.txt, /work/compile.code, /work/cases/N/{out,err,code,ms,timeout}
set -u
T="${RUN_TIMEOUT:-3}"
LIMIT=65536
cd /work
# main.c 면 gcc 로 컴파일, main.sh 면 bash 로 실행(셸 실습)
if [ -f src/main.c ]; then
  (cd src && gcc -std=gnu11 -O2 -Wall -pthread -o /work/main main.c) >compile.txt 2>&1
  echo $? > compile.code
  [ "$(cat compile.code)" = "0" ] || exit 0
  RUN=(./main)
else
  : > compile.txt; echo 0 > compile.code
  RUN=(bash ./main.sh)
fi
for c in /work/cases/*/; do
  c="${c%/}"
  d="/tmp/run"; rm -rf "$d"; mkdir -p "$d"; cp -r /work/src/. "$d/"; [ -f /work/main ] && cp /work/main "$d/main"
  mapfile -t ARGS < <( [ -f "$c/args" ] && cat "$c/args" )
  cd "$d"
  s=$(date +%s%N)
  timeout -s KILL "$T" "${RUN[@]}" "${ARGS[@]}" < "$c/stdin" > >(head -c $LIMIT > "$c/out") 2> >(head -c $LIMIT > "$c/err")
  code=$?
  e=$(date +%s%N)
  wait
  echo $code > "$c/code"
  echo $(( (e - s) / 1000000 )) > "$c/ms"
  [ $code -eq 137 ] && [ $(( (e - s) / 1000000 )) -ge $(( T * 1000 - 50 )) ] && touch "$c/timeout"
  # 프로그램이 만든 파일 목록(리다이렉션 실습 확인용)
  ls -1 "$d" | grep -vxE "main|main.sh" > "$c/files" 2>/dev/null
  cd /work
done
