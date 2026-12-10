import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../../scripts/phase1/cloudflare-route-diagnostic/worker.mjs";

test("diagnostic worker is fixed-target, authenticated, GET-only and body-minimizing", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  let fetchedUrl;
  let fetchedOptions;

  globalThis.fetch = async (url, options) => {
    fetchCalls += 1;
    fetchedUrl = String(url);
    fetchedOptions = options;
    return new Response("upstream fixture", {
      status: 403,
      headers: {
        server: "cloudflare",
        "cf-ray": "fixture-ray",
        "cf-mitigated": "challenge",
        "content-type": "text/html",
      },
    });
  };

  try {
    const noAuth = await worker.fetch(new Request("https://worker.test/probe"), {});
    assert.equal(noAuth.status, 401);
    assert.equal(fetchCalls, 0);

    const wrongRoute = await worker.fetch(
      new Request("https://worker.test/other", { headers: { authorization: "Bearer secret" } }),
      { DIAGNOSTIC_TOKEN: "secret" },
    );
    assert.equal(wrongRoute.status, 404);
    assert.equal(fetchCalls, 0);

    const post = await worker.fetch(
      new Request("https://worker.test/probe", {
        method: "POST",
        headers: { authorization: "Bearer secret" },
      }),
      { DIAGNOSTIC_TOKEN: "secret" },
    );
    assert.equal(post.status, 405);
    assert.equal(fetchCalls, 0);

    const response = await worker.fetch(
      new Request("https://worker.test/probe", {
        headers: { authorization: "Bearer secret" },
      }),
      { DIAGNOSTIC_TOKEN: "secret" },
    );
    assert.equal(response.status, 200);
    assert.equal(fetchCalls, 1);
    assert.equal(fetchedUrl, "https://demonicscans.org/pvp.php");
    assert.equal(fetchedOptions.method, "GET");
    assert.equal(fetchedOptions.redirect, "manual");

    const result = await response.json();
    assert.equal(result.upstream.status, 403);
    assert.equal(result.upstream.headers.cfMitigated, "challenge");
    assert.equal(result.upstream.bodyBytesRead, Buffer.byteLength("upstream fixture"));
    assert.equal(typeof result.upstream.bodySha256, "string");
    assert.equal(result.upstream.bodySha256.length, 64);
    assert.equal("body" in result.upstream, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
