import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { oauthParams, percentEncode, signatureBaseString, sign } from "./oauth";

// Reference vector from Twitter's "Creating a signature" OAuth 1.0a documentation.
const twitter = {
  method: "POST",
  url: "https://api.twitter.com/1.1/statuses/update.json",
  params: {
    include_entities: "true",
    status: "Hello Ladies + Gentlemen, a signed OAuth request!",
    oauth_consumer_key: "xvz1evFS4wEEPTGEFPHBog",
    oauth_nonce: "kYjzVBkNmfWXLgBg1vuRbPC9ERIWTZOhAt7",
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: "1318622958",
    oauth_token: "370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb",
    oauth_version: "1.0",
  },
  consumerSecret: "kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw",
  tokenSecret: "LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE",
};

describe("oauth1", () => {
  it("percent-encodes per RFC 3986", () => {
    expect(percentEncode("Ladies + Gentlemen!*'()")).toBe("Ladies%20%2B%20Gentlemen%21%2A%27%28%29");
  });

  it("builds the exact reference signature base string", () => {
    expect(signatureBaseString(twitter.method, twitter.url, twitter.params)).toBe(
      "POST&https%3A%2F%2Fapi.twitter.com%2F1.1%2Fstatuses%2Fupdate.json&include_entities%3Dtrue%26oauth_consumer_key%3Dxvz1evFS4wEEPTGEFPHBog%26oauth_nonce%3DkYjzVBkNmfWXLgBg1vuRbPC9ERIWTZOhAt7%26oauth_signature_method%3DHMAC-SHA1%26oauth_timestamp%3D1318622958%26oauth_token%3D370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb%26oauth_version%3D1.0%26status%3DHello%2520Ladies%2520%252B%2520Gentlemen%252C%2520a%2520signed%2520OAuth%2520request%2521",
    );
  });

  it("signs with key = encode(consumerSecret)&encode(tokenSecret)", () => {
    const base = signatureBaseString(twitter.method, twitter.url, twitter.params);
    const expected = createHmac("sha1", `${twitter.consumerSecret}&${twitter.tokenSecret}`).update(base).digest("base64");
    expect(sign({ ...twitter, algorithm: "sha1" })).toBe(expected);
  });

  it("oauthParams adds signed WooCommerce params incl. query", () => {
    const p = oauthParams({
      method: "GET",
      url: "http://localhost:8088/wp-json/wc/v3/products",
      query: { sku: "A B", per_page: "10" },
      consumerKey: "ck_1",
      consumerSecret: "cs_1",
      nonce: "abc",
      timestamp: "1700000000",
    });
    expect(p).toMatchObject({
      oauth_consumer_key: "ck_1",
      oauth_nonce: "abc",
      oauth_timestamp: "1700000000",
      oauth_signature_method: "HMAC-SHA256",
    });
    const expected = sign({
      method: "GET",
      url: "http://localhost:8088/wp-json/wc/v3/products",
      params: { sku: "A B", per_page: "10", oauth_consumer_key: "ck_1", oauth_nonce: "abc", oauth_timestamp: "1700000000", oauth_signature_method: "HMAC-SHA256" },
      consumerSecret: "cs_1",
      tokenSecret: "",
      algorithm: "sha256",
    });
    expect(p.oauth_signature).toBe(expected);
  });
});
