#!/bin/zsh
# Step 0 for a list of case ids in a file. Run with your keys in the environment: zsh scripts/self-check-list.sh <ids file> <log name>
cd "${0:h}/.."
node src/run.mjs --self-check --case "$(cat $1)" > results/$2.log 2>&1
echo DONE >> results/$2.log
