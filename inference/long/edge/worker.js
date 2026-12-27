import { Container, getContainer } from "@cloudflare/containers";

export class LongInference extends Container {
  defaultPort = 8080;
  sleepAfter = "5m";
  enableInternet = true;
  envVars = {
    TYPESAFE_API_KEY: this.env.TYPESAFE_API_KEY,
    CLASSIFIER_LONG_KEY: this.env.CLASSIFIER_LONG_KEY,
  };
}

export class TraceInference extends Container {
  defaultPort = 8080;
  sleepAfter = "5m";
  enableInternet = true;
}

export default {
  async fetch(request, env) {
    // Reject unauthenticated requests before they can start a container.
    const encode = value => new TextEncoder().encode(value);
    const actual = encode(request.headers.get("authorization") || "");
    const expected = encode("Bearer " + env.CLASSIFIER_LONG_KEY);
    if (!env.CLASSIFIER_LONG_KEY || actual.length !== expected.length ||
        !crypto.subtle.timingSafeEqual(actual, expected)) return new Response(null, { status: 401 });
    if (request.method === "POST" && new URL(request.url).pathname === "/v1/traces") {
      const workspace = request.headers.get("x-trace-workspace");
      if (!workspace) return new Response(null, { status: 401 });
      return getContainer(env.TRACES, "traces").fetch(new Request(request, {
        headers: { authorization: workspace, "content-type": "application/json" },
      }));
    }
    if (request.method !== "POST" || new URL(request.url).pathname !== "/v1/systemone")
      return new Response(null, { status: 404 });
    return getContainer(env.INFERENCE, "primary").fetch(request);
  },
};
