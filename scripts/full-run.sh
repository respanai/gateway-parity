#!/bin/zsh
# One same-day run of every case on every gateway. Run with your keys in the environment: zsh scripts/full-run.sh <label>
cd "${0:h}/.."
label=${1:-full}
zsh scripts/start-local.sh
until curl -s -m 3 -o /dev/null http://localhost:4000/health/liveliness && curl -s -m 3 -o /dev/null http://localhost:8080/v1/models; do sleep 3; done
ALL=respan2,openrouter,vercel,litellm,bifrost
node src/run.mjs --gateways $ALL > results/$label-main.log 2>&1; echo STEP_DONE >> results/$label-main.log
node src/run.mjs --gateways $ALL --sweep --baseline-runs 1 > results/$label-sweep.log 2>&1; echo STEP_DONE >> results/$label-sweep.log
docker stop bench-litellm bench-bifrost >/dev/null
echo ALL_DONE >> results/$label-sweep.log
