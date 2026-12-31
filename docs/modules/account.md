# account

Owner: artem. Paths: `apps/web/src/account/`, `/api/auth`, `/api/captains`, `/api/me`, `/api/stats`, `/captains`, `/c/:handle`.

**Purpose.** Sign-in with a wallet signature, one-time nonces, profiles, captain metrics, header counters.

**Public API.** The routes above. The session cookie is read by everyone through `apps/web/src/shared/`.

**Rules.** A nonce works once and only for its purpose. Metrics use only trades read from the chain; the captain is not crew.
