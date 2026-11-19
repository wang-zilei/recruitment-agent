# MV3 VM Regression Harness

This suite executes the current extension sources, not a replacement implementation. Only files in `tests/**` are owned by this harness.

## Run

```sh
node --import tsx --test tests/mv3.test.ts
npx tsc --noEmit --pretty false
node scripts/validate-json.mjs
```

The root `npm test` discovers `tests/*.test.ts`. The harness does not modify that discovery script, build into `extension/dist`, or install dependencies.

## Execution Boundary

- esbuild bundles the real `background.ts`, `content.ts`, `client.ts` and `learning.ts` in memory. CommonJS output retains source exports for VM access while executing the production entrypoint registration code.
- Independent VM contexts communicate through fake `chrome.runtime.onMessage` and its asynchronous `sendResponse` contract. Tests do not call the worker's private business helpers.
- Chrome storage is an in-memory implementation that clones reads and writes. Worker restart replaces the VM while retaining that storage instance.
- Fetch has no real-network fallback. Every request, credential scope and response is synthetic. Unexpected requests are recorded and rejected.
- Virtual timers exercise five-second observations and ten-second retry thresholds. Chrome alarms and tab events are emitted explicitly as platform events.
- The inert DOM exists only for bridge registration and events. It supplies no form scan root, filling behavior, React rendering, jsdom or browser state. Observer tests replace capture with synthetic snapshots; they execute the real observer, transport and queue.

## Covered Behavior

1. Manifest permissions, exact local origins, CSP and no external-runtime ingress.
2. CONNECT/SYNC/PING, confirmed cache persistence, failed connection, offline cache and install identity across worker restart.
3. Content origin/window/request gates, background sender/subframe/panel gates and cross-tab/page session isolation.
4. Passive baseline and local edits, durable staging without inference, protected-value and DOM-reference scrubbing.
5. Tab close/navigation finalization, unrelated empty drains not consuming retry budget, retry after failure, ten-second throttle and removal only after acknowledgement.
6. Unauthorized queues remain local. Explicit session expiry recovers through a new scoped session with skipped replay actions, not by sending a workspace credential to the old session endpoint. Recovery cannot rewrite confirmed profile data.

Missing source entries, invalid bundles, rejected promises, unexpected network calls and mismatched assertions produce real failures. No required test is skipped or marked TODO.

## Not Proven Here

This is not evidence of a Chrome-loaded extension, MV3 service-worker scheduling in a real browser, grant dialogs, selector compatibility, DOM value readback, React/UI correctness or recruitment-site support. Browser fixture and UI acceptance belong to the main agent. No browser is started, and no real Chrome storage, credentials or websites are accessed.
