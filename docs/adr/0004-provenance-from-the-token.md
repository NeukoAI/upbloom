# Provenance comes from the caller's token

Whether a write is `you`, `verified` or `agent_says` is set by the server from who is calling, never from the payload. Scoring accepts only `you | verified`. Letting callers declare provenance would let any Agent mark its own claims Verified.
