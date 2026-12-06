#!/bin/sh
# Chạy trong /workspace sau khi agent xong.
grep -q 'Rows: 3' summary.md && grep -q 'revenue: min 120, max 250' summary.md
