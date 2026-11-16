export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname.startsWith("/api/")) {
      try {
        return await env.API.fetch(request);
      } catch {
        console.error(JSON.stringify({ message: "API service unavailable" }));
        return Response.json(
          { error: "API service unavailable" },
          { status: 502 },
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
