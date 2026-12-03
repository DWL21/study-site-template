# 실습 코드 실행용 이미지. 실행할 때마다 네트워크 없이 일회용으로 띄운다 (server.mjs 의 docker run 옵션 참고)
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc libc6-dev coreutils procps \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -u 10001 -M -s /usr/sbin/nologin runner
COPY run.sh /usr/local/bin/run.sh
RUN chmod 755 /usr/local/bin/run.sh
USER 10001
WORKDIR /work
ENTRYPOINT ["/usr/local/bin/run.sh"]
