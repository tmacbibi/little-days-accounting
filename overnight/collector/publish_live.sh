#!/usr/bin/env bash
# 把 live.json 與 track.json 以「單一提交」推到 overnight-live 分支（覆蓋，不累積歷史）
set -euo pipefail
root="$(cd "$1" && pwd)"; tmp="$(mktemp -d)"; url="$(git -C "$root" remote get-url origin)"
for f in live.json track.json; do [ -f "$root/$f" ] && cp "$root/$f" "$tmp/"; done
cd "$tmp"; git init -q; git checkout -q -b overnight-live
git config user.name 'github-actions[bot]'; git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
if h="$(git -C "$root" config --get-all http.https://github.com/.extraheader)"; then git config http.https://github.com/.extraheader "$h"; fi
git add -A; git commit -qm "live $(TZ=Asia/Taipei date '+%F %T')"; git push -qf "$url" overnight-live
rm -rf "$tmp"
