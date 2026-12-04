#!/bin/zsh
# Realtime-capable model IDs per provider (IDs only).
echo "== OpenAI"; curl -sS https://api.openai.com/v1/models -H "Authorization: Bearer $OPENAI_API_KEY" | jq -r '.data[].id' | grep -iE 'realtime|live' | sort
echo "== Gemini (bidiGenerateContent)"; curl -sS "https://generativelanguage.googleapis.com/v1beta/models?pageSize=300" -H "x-goog-api-key: $GEMINI_API_KEY" | jq -r '.models[] | select(.supportedGenerationMethods | index("bidiGenerateContent")) | .name' | sort
echo DONE
