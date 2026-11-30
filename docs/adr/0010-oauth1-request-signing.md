# 0010. OAuth 1.0a request signing for the WooCommerce API

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
WooCommerce accepts consumer key and secret as HTTP Basic auth only over HTTPS. The local demo store runs on plain HTTP (`http://localhost:8088`), and many test stores do too. For HTTP, WooCommerce supports one-legged OAuth 1.0a, where the key and a signature travel in the query string.

## Decision
`packages/woo/src/oauth.ts` signs each request with OAuth 1.0a using HMAC-SHA256 (`oauth_signature_method=HMAC-SHA256`), a random nonce and a timestamp, with an empty token secret. The signature covers the method, the URL without its query string, and the sorted, percent-encoded query parameters. `WooClient` (`packages/woo/src/client.ts`) adds the parameters to every call. The client is built from `WOO_URL`, `WOO_CONSUMER_KEY` and `WOO_CONSUMER_SECRET` (`wooClientFromEnv`). Unit tests cover the encoding and signature (`oauth.test.ts`) and the integration tests run against the real store.

## Consequences
- Verified on plain HTTP (the local store and all integration tests). HTTPS stores are expected to accept the same signature, but this has not been tested; behind a TLS-terminating proxy, the URL scheme that is signed must match what WordPress sees.
- The consumer key, nonce, timestamp and signature travel in the URL query string (the consumer secret is never sent), so they can end up in server access logs. Use a dedicated key that can be revoked, and prefer HTTPS for a real store.
- The signature depends on exact parameter encoding. Only simple query values are signed (sku, slug, status, page, per_page), which the integration tests exercise.
