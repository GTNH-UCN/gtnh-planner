#!/bin/sh
set -eu
release_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
docker compose version >/dev/null
docker load --input "$release_dir/image.tar.gz"
IFS=' ' read -r release_image expected_image_id < "$release_dir/image-reference.txt"
actual_image_id=$(docker image inspect --format '{{.Id}}' "$release_image")
if [ "$actual_image_id" != "$expected_image_id" ]; then
  printf '镜像身份不符，停止启动。\n' >&2
  exit 1
fi
docker compose --project-name gtnh-planner-bundled --file "$release_dir/compose.yaml" up -d --pull never --wait --wait-timeout 600
printf '已启动。默认地址：http://localhost:3330；查看日志：docker compose -p gtnh-planner-bundled -f "%s/compose.yaml" logs --tail 100\n' "$release_dir"
