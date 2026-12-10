const TARGET_URL = "https://demonicscans.org/pvp.php";
const MAX_BODY_BYTES = 1024 * 1024;

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function safeLocation(value) {
  if (!value) return null;
  try {
    const parsed = new URL(value, TARGET_URL);
    return parsed.origin + parsed.pathname;
  } catch {
    return "unparseable";
  }
}

async function fingerprintBody(response) {
  const reader = response.body?.getReader();
  const chunks = [];
  let bytesRead = 0;
  let truncated = false;

  if (reader) {
    while (bytesRead < MAX_BODY_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = MAX_BODY_BYTES - bytesRead;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(chunk);
      bytesRead += chunk.byteLength;
      if (chunk.byteLength < value.byteLength || bytesRead === MAX_BODY_BYTES) {
        truncated = true;
        await reader.cancel();
        break;
      }
    }
  }

  const body = new Uint8Array(bytesRead);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const digest = await crypto.subtle.digest("SHA-256", body);
  const bodySha256 = Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");

  return { bodyBytesRead: bytesRead, bodyTruncated: truncated, bodySha256 };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== "/probe") {
      return new Response("Not found", { status: 404 });
    }
    if (request.method !== "GET") {
      return new Response("GET only", { status: 405, headers: { allow: "GET" } });
    }
    if (!env.DIAGNOSTIC_TOKEN ||
        request.headers.get("authorization") !== "Bearer " + env.DIAGNOSTIC_TOKEN) {
      return new Response("Unauthorized", { status: 401 });
    }

    try {
      const upstream = await fetch(TARGET_URL, {
        method: "GET",
        redirect: "manual",
        headers: {
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "cache-control": "no-cache",
        },
        cf: { cacheTtl: 0, cacheEverything: false },
      });
      const fingerprint = await fingerprintBody(upstream);

      return jsonResponse({
        diagnostic: "veyra-phase1-cloudflare-route-v1",
        checkedAt: new Date().toISOString(),
        target: TARGET_URL,
        request: {
          method: "GET",
          workerColo: request.cf?.colo ?? null,
        },
        upstream: {
          status: upstream.status,
          statusText: upstream.statusText,
          redirected: upstream.redirected,
          headers: {
            server: upstream.headers.get("server"),
            cfRay: upstream.headers.get("cf-ray"),
            cfMitigated: upstream.headers.get("cf-mitigated"),
            cfCacheStatus: upstream.headers.get("cf-cache-status"),
            contentType: upstream.headers.get("content-type"),
            date: upstream.headers.get("date"),
            location: safeLocation(upstream.headers.get("location")),
          },
          ...fingerprint,
        },
      });
    } catch {
      return jsonResponse({
        diagnostic: "veyra-phase1-cloudflare-route-v1",
        checkedAt: new Date().toISOString(),
        target: TARGET_URL,
        request: { method: "GET", workerColo: request.cf?.colo ?? null },
        upstream: { fetchError: true },
      }, 502);
    }
  },
};
