// main.ts - Deno Deploy (Pro) simple path-based streaming proxy
import { serve } from "https://deno.land/std@0.203.0/http/server.ts";

const ALLOWED_HOSTS = ["mediafire.com", "www.mediafire.com"];

function isAllowedHost(u: URL) {
  return ALLOWED_HOSTS.some(h => u.hostname === h || u.hostname.endsWith("." + h));
}

serve(async (req) => {
  try {
    const reqUrl = new URL(req.url, `http://${req.headers.get("host")}`);
    const targetRaw = decodeURIComponent(reqUrl.pathname.slice(1));
    if (!targetRaw) return new Response("Missing target URL", { status: 400 });

    let target: URL;
    try {
      target = new URL(targetRaw);
    } catch {
      return new Response("Invalid target URL", { status: 400 });
    }

    if (!isAllowedHost(target)) {
      return new Response("Host not allowed", { status: 403 });
    }

    const forwardHeaders = new Headers();
    const incomingRange = req.headers.get("range");
    if (incomingRange) forwardHeaders.set("range", incomingRange);

    forwardHeaders.set("user-agent", "Mozilla/5.0 (compatible; DenoProxy/1.0)");
    const accept = req.headers.get("accept");
    if (accept) forwardHeaders.set("accept", accept);
    const referer = req.headers.get("referer");
    if (referer) forwardHeaders.set("referer", referer);

    const resp = await fetch(target.toString(), {
      method: "GET",
      headers: forwardHeaders,
      redirect: "follow",
    });

    const outHeaders = new Headers();
    const hopByHop = new Set([
      "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
      "te", "trailers", "transfer-encoding", "upgrade"
    ]);

    for (const [k, v] of resp.headers) {
      if (!hopByHop.has(k.toLowerCase())) {
        outHeaders.set(k, v);
      }
    }

    outHeaders.set("access-control-allow-origin", "*");
    outHeaders.set("access-control-allow-headers", "range, x-requested-with");
    outHeaders.set("access-control-expose-headers", "Content-Length, Content-Range, Accept-Ranges");

    return new Response(resp.body, {
      status: resp.status,
      headers: outHeaders,
    });

  } catch (err) {
    console.error("Proxy error:", err);
    return new Response("Internal server error", { status: 500 });
  }
});
