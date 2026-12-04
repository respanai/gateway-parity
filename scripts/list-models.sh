#!/bin/zsh
# Print the model IDs each provider offers right now (IDs only, no keys).
# Run with your keys in the environment: zsh scripts/list-models.sh
set -u

echo "== OpenAI (non-dated chat-capable IDs)"
curl -sS https://api.openai.com/v1/models -H "Authorization: Bearer $OPENAI_API_KEY" \
  | jq -r '.data[].id' | grep -E '^(gpt|o[0-9])' | grep -vE '[0-9]{4}-[0-9]{2}-[0-9]{2}|realtime|audio|transcribe|tts|image|search' | sort

echo "== Anthropic"
curl -sS https://api.anthropic.com/v1/models -H "x-api-key: $ANTHROPIC_API_KEY" -H "anthropic-version: 2023-06-01" \
  | jq -r '.data[].id' | sort

echo "== Gemini (supports generateContent)"
curl -sS "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200" -H "x-goog-api-key: $GEMINI_API_KEY" \
  | jq -r '.models[] | select(.supportedGenerationMethods | index("generateContent")) | .name' | sed 's#^models/##' | grep -i gemini | sort

echo "== OpenRouter key check"
curl -sS https://openrouter.ai/api/v1/key -H "Authorization: Bearer $OPENROUTER_API_KEY" \
  | jq -r 'if .data then "ok: limit \(.data.limit), usage \(.data.usage)" else "error: \(.error.message // .)" end'
