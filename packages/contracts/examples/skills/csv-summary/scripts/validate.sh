#!/bin/sh
# Kiểm tra tệp CSV tồn tại, có header và ít nhất một dòng dữ liệu.
f="$1"
[ -f "$f" ] || { echo "error: file not found: $f" >&2; exit 1; }
lines=$(grep -c '' "$f")
[ "$lines" -ge 2 ] || { echo "error: CSV needs a header and at least one row" >&2; exit 2; }
echo "ok: $f"
