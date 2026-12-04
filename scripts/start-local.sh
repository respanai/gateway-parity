#!/bin/zsh
# Start LiteLLM and Bifrost locally with provider keys from the environment.
# Run with your keys in the environment: zsh scripts/start-local.sh
cd "${0:h}/.."
docker rm -f bench-litellm bench-bifrost >/dev/null 2>&1
docker run -d --name bench-litellm -p 4000:4000 \
  -e OPENAI_API_KEY -e ANTHROPIC_API_KEY -e GEMINI_API_KEY -e LITELLM_MASTER_KEY=sk-bench-local \
  -v "$PWD/local/litellm/config.yaml:/app/config.yaml" \
  ghcr.io/berriai/litellm:main-stable --config /app/config.yaml >/dev/null && echo "litellm started"
docker run -d --name bench-bifrost -p 8080:8080 \
  -e OPENAI_API_KEY -e ANTHROPIC_API_KEY -e GEMINI_API_KEY \
  -v "$PWD/local/bifrost:/app/data" \
  maximhq/bifrost:latest >/dev/null && echo "bifrost started"
