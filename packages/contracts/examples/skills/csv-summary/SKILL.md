---
name: csv-summary
description: Summarize a CSV file into summary.md (row count, columns, numeric stats). Use when the user asks to summarize, profile or describe a CSV/tabular data file.
---

# CSV summary

Follow these steps in order. Paths are relative to this skill directory.

1. Validate the input file: run `sh scripts/validate.sh <file.csv>`. Stop and report the error if it fails.
2. Compute the summary: run `node scripts/summarize.mjs <file.csv>`.
3. Write the command output to `summary.md` in the working directory (do not edit the numbers).
4. Reply with a one-line confirmation that includes the row count.
