import { createHmac, randomBytes } from "node:crypto";

/**
 * Minimal one-legged OAuth 1.0a, as WooCommerce requires for REST calls over plain HTTP
 * (Basic auth is only accepted over HTTPS).
 */

export function percentEncode(s: string): string {
  return encodeURIComponent(s).replace(/[!*'()]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

export function signatureBaseString(method: string, url: string, params: Record<string, string>): string {
  const normalized = Object.entries(params)
    .map(([k, v]) => [percentEncode(k), percentEncode(v)] as const)
    .sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return [method.toUpperCase(), percentEncode(url), percentEncode(normalized)].join("&");
}

export function sign(input: {
  method: string;
  url: string;
  params: Record<string, string>;
  consumerSecret: string;
  tokenSecret: string;
  algorithm: "sha1" | "sha256";
}): string {
  const key = `${percentEncode(input.consumerSecret)}&${percentEncode(input.tokenSecret)}`;
  return createHmac(input.algorithm, key)
    .update(signatureBaseString(input.method, input.url, input.params))
    .digest("base64");
}

/** Returns the oauth_* query params (including the signature) for a WooCommerce request. */
export function oauthParams(input: {
  method: string;
  /** URL without query string */
  url: string;
  query: Record<string, string>;
  consumerKey: string;
  consumerSecret: string;
  nonce?: string;
  timestamp?: string;
}): Record<string, string> {
  const oauth: Record<string, string> = {
    oauth_consumer_key: input.consumerKey,
    oauth_nonce: input.nonce ?? randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA256",
    oauth_timestamp: input.timestamp ?? Math.floor(Date.now() / 1000).toString(),
  };
  const signature = sign({
    method: input.method,
    url: input.url,
    params: { ...input.query, ...oauth },
    consumerSecret: input.consumerSecret,
    tokenSecret: "",
    algorithm: "sha256",
  });
  return { ...oauth, oauth_signature: signature };
}
