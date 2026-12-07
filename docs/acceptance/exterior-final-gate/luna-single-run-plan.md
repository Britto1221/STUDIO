# Deferred independent Luna run

Scope is one two-storey library and community learning centre conversation, from an undeveloped functional brief through concept exploration, selection, development, inspection and delivery. Supply no authored solution or saved fixture. The architectural acceptance gate remains open.

The proposed model is `gpt-6-luna` on the standard Responses API. Proposed limits are 24 paid generation calls, at most 100,000 input tokens and 8,192 output tokens per call. The adapter must reserve an upper bound before each call, including tool and visual context, stop at the request or spend limit, reconcile receipts, and retain the full reservation when usage is missing. The historical 15-brief harness is separate. A dedicated bounded single-run adapter still needs verification.

Published standard rates are $0.10 input, $0.125 cache-write input, and $0.50 output per million tokens. Reserving $0.138 input and $0.55 output per million covers the cache-write rate with a 10% premium and round-up. The capped estimate is `24 × (100,000 × 0.138 + 8,192 × 0.55) / 1,000,000 = $0.4393344`. Proposed hard cap is **US$0.45**. Use the isolated local database and local Studio tools. [Official model pricing](https://developers.openai.com/api/docs/models/gpt-6-luna)

This document records a proposed budget. Live requests require separate explicit permission after offline acceptance.
