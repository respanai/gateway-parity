#!/bin/zsh
# Recreate Bifrost with a clean config store. Run with your keys in the environment: zsh scripts/restart-bifrost.sh
cd "${0:h}/.."
docker rm -f bench-bifrost >/dev/null 2>&1
rm -rf local/bifrost/config.db* local/bifrost/logs local/bifrost/logs.db*
docker run -d --name bench-bifrost -p 8080:8080 \
  -e OPENAI_API_KEY -e ANTHROPIC_API_KEY -e GEMINI_API_KEY \
  -v "$PWD/local/bifrost:/app/data" maximhq/bifrost:latest >/dev/null && echo "bifrost restarted"
