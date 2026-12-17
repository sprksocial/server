import { Client, XRPCInvalidResponseError } from "@atp/xrpc";
import { createServer } from "@atp/xrpc-server";
import { assertEquals, assertRejects } from "@std/assert";

import * as com from "../lex/com.ts";
import * as so from "../lex/so.ts";
import { createApp } from "../main.ts";
import { createMockContext } from "./util.ts";

Deno.test("generated queries round-trip through the XRPC client and Hono", async () => {
  const server = createServer();
  const method = so.sprk.feed.getFeedSkeleton;
  server.add(method, {
    handler: ({ params }) =>
      Promise.resolve({
        encoding: "application/json",
        body: { feed: [], cursor: String(params.limit) },
      }),
  });
  const client = new Client(async (path, init) =>
    await server.app.request(path, init)
  );
  const feed = "at://did:plc:test/so.sprk.feed.generator/test";
  const params = { feed, limit: 12 } as const;
  const result = await client.call(method, { params, validateRequest: true });
  assertEquals(result.data, { feed: [], cursor: "12" });

  const defaults = await server.app.request(
    `/xrpc/${method.$nsid}?feed=${feed}`,
  );
  assertEquals(await defaults.json(), { feed: [], cursor: "50" });

  const invalid = await server.app.request(
    `/xrpc/${method.$nsid}?feed=${feed}&limit=0`,
  );
  assertEquals(invalid.status, 400);
  assertEquals((await invalid.json()).error, "InvalidRequest");

  const badGenerator = new Client(() =>
    Promise.resolve(Response.json({ feed: false }))
  );
  await assertRejects(
    () => badGenerator.call(method, { params }),
    XRPCInvalidResponseError,
  );
});

Deno.test("getRepo preserves binary responses without a JSON schema", async () => {
  const bytes = new Uint8Array([0, 127, 128, 255]);
  const client = new Client(() =>
    Promise.resolve(
      new Response(bytes, {
        headers: { "content-type": "application/vnd.ipld.car" },
      }),
    )
  );
  const result = await client.call(com.atproto.sync.getRepo, {
    params: { did: "did:plc:test" },
  });
  assertEquals(result.data, bytes);
});

Deno.test("generated procedures validate JSON before invoking the handler", async () => {
  const ctx = createMockContext();
  const seen = new Set<string>();
  ctx.dataplane.notifications.updateNotificationSeen = (_, timestamp) => {
    seen.add(timestamp);
    return Promise.resolve();
  };
  const app = createApp(ctx);
  const updateSeen = (seenAt: string) => {
    const body = JSON.stringify({ seenAt });
    return app.request("/xrpc/so.sprk.notification.updateSeen", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(new TextEncoder().encode(body).length),
        "authorization": `Basic ${btoa("admin:test")}`,
        "appview-as-did": "did:plc:test",
      },
      body,
    });
  };
  const invalid = await updateSeen("invalid");
  assertEquals(invalid.status, 400);
  assertEquals((await invalid.json()).error, "InvalidRequest");
  assertEquals(seen.size, 0);

  const timestamp = "2026-01-01T00:00:00.000Z";
  const valid = await updateSeen(timestamp);
  assertEquals(valid.status, 200);
  assertEquals(await valid.text(), "");
  assertEquals([...seen], [timestamp]);
});
