---
'@tanstack/svelte-query': patch
---

Sync `createMutation` result when subscribing or updating options so mutations started or settled while unsubscribed and `mutationKey` resets update reactive state immediately without stale queued notifications overwriting resets.
