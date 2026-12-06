#!/bin/zsh
# Run on the till, with the USB printer installed in macOS.
set -eu
umask 077
cd "${0:A:h}"
config="$PWD/pairing.json"
field() { /usr/bin/plutil -extract "$1" raw -o - "$2"; }
base=$(field endpoint "$config")
ticket=$(field ticket "$config")
[[ "$base" == https://* || "$base" == http://127.0.0.1:*/* || "$base" == http://localhost:*/* ]] || { echo "需要 HTTPS 服务地址"; exit 1; }
[[ "$ticket" =~ '^[a-f0-9]{64}$' ]] || exit 1
directory="$HOME/Library/Application Support/LingDian/Printers/$ticket"
mkdir -p "$directory"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pdfPrinter="保存为 PDF（测试）"
if [[ ! -f "$directory/device" ]]; then
  queues=("${(@f)$(LC_ALL=C /usr/bin/lpstat -a 2>/dev/null | /usr/bin/awk '{print $1}')}")
  [[ -n "${queues[1]:-}" ]] || queues=()
  queues+=("$pdfPrinter")
  echo "选择小票打印机"
  for ((i=1; i<=${#queues}; i++)); do printf '%d) %s\n' "$i" "${queues[i]}"; done
  read -r 'choice?输入编号：' || exit 1
  [[ "$choice" == <1-> && "$choice" -le "${#queues}" ]] || { echo "无效的打印机编号"; exit 1; }
  printer=${queues[choice]}
  printf '%s' "$printer" > "$directory/printer"
  /usr/bin/openssl rand -hex 32 > "$directory/device.tmp"
  mv "$directory/device.tmp" "$directory/device"
fi
printer=$(cat "$directory/printer")
if [[ "$printer" == "$pdfPrinter" ]]; then
  output="$PWD/测试小票"
  mkdir -p "$output"
  echo "PDF 将保存在 $output"
fi
printf 'Authorization: Bearer %s' "$(cat "$directory/device")" > "$work/header"
# Keep device credentials outside command arguments. Never follow redirects.
post() {
  local route=$1 payload=${2:-'{}'} code
  code=$(printf '%s' "$payload" | /usr/bin/curl --silent --show-error --connect-timeout 5 --max-time 20 \
    --header @"$work/header" --header 'Content-Type: application/json' --data-binary @- \
    --output "$work/response" --write-out '%{http_code}' "$base/$route") || return 1
  case "$code" in
    2??) [[ "$(field code "$work/response")" == 0 ]] ;;
    401|403) echo "绑定已失效。请在门店设置重新下载助手。" >&2; exit 1 ;;
    *) return 1 ;;
  esac
}
# Construct the enrollment JSON with the system encoder, including unusual printer names.
/usr/bin/plutil -create xml1 "$work/enroll"
/usr/bin/plutil -insert ticket -string "$ticket" "$work/enroll"
/usr/bin/plutil -insert printerName -string "$printer" "$work/enroll"
until post enroll "$(/usr/bin/plutil -convert json -o - "$work/enroll")"; do echo "连接失败，正在重试…"; sleep 5; done
echo "已连接 $printer。请保持助手运行，可以关闭商家网页。"
while true; do
  if ! post next; then sleep 5; continue; fi
  id=$(field data.id "$work/response")
  if [[ -z "$id" ]]; then sleep 4; continue; fi
  [[ "$id" =~ '^[A-Za-z0-9_-]+$' ]] || exit 1
  if /usr/bin/plutil -extract data.rtf raw -o "$work/receipt.rtf" "$work/response" 2>/dev/null; then
    sourceFile="$work/receipt.rtf"
  else
    sourceFile="$work/receipt.txt"
    /usr/bin/plutil -extract data.receipt raw -o "$sourceFile" "$work/response"
  fi
  if ! post "$id/start" || [[ "$(field data.acquired "$work/response")" != true ]]; then continue; fi
  result=FAILED
  if /usr/bin/osascript -l JavaScript "$PWD/render-receipt.js" "$sourceFile" "$work/receipt.pdf"; then
    if [[ "$printer" == "$pdfPrinter" ]]; then
      if mv "$work/receipt.pdf" "$output/$id.pdf"; then result=PDF_SAVED; fi
    elif /usr/bin/lp -d "$printer" -t "LingDian-$id" -- "$work/receipt.pdf"; then
      result=SUBMITTED
    fi
  fi
  rm -f "$sourceFile" "$work/receipt.pdf"
  until post "$id/finish" "{\"status\":\"$result\"}"; do sleep 4; done
done
