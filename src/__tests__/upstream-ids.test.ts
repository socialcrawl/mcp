import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../server.js";
import { ENDPOINTS } from "../data/endpoints.js";
import { PLATFORMS } from "../data/platforms.js";
import { endpointStructured } from "../tools/endpoint.js";
import { findBanned } from "../resources/supplier-tokens.js";

/**
 * MCP-14 (04/12/2026): the API's dispatch ids (`dfs-*`, `apify-*`, `rapidapi-*`)
 * name its suppliers, so neither the published package nor the dump committed to
 * this public repo carries one. The dump holds opaque source labels and the bundled
 * data keeps only `multiSource`. (Plain names such as tavily or github are public
 * platform names; the supplier names themselves are held by the opacity tests too.)
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DISPATCH_ID = /\b(?:dfs|apify|rapidapi)-[a-z]/i;

describe("upstream dispatch ids never reach an agent", () => {
  it("the bundled data names no supplier and no dispatch id", () => {
    const dir = join(ROOT, "src/data");
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(findBanned(text), f).toBeUndefined();
      expect(DISPATCH_ID.exec(text)?.[0], f).toBeUndefined();
    }
  });

  it("the committed registry dump carries opaque source labels only", () => {
    const dump = JSON.parse(readFileSync(join(ROOT, "registry-dump.json"), "utf8")) as {
      endpoints: { upstream: { kind: string; fallbackKinds?: string[] } }[];
    };
    expect(findBanned(JSON.stringify(dump.endpoints.map((e) => e.upstream)))).toBeUndefined();
    for (const e of dump.endpoints) {
      expect(e.upstream.kind).toBe("primary");
      for (const [i, k] of (e.upstream.fallbackKinds ?? []).entries()) expect(k).toBe(`fallback-${i + 1}`);
    }
    const multi = dump.endpoints.filter((e) => (e.upstream.fallbackKinds?.length ?? 0) > 0).length;
    expect(multi).toBeGreaterThan(0);
    expect(ENDPOINTS.filter((e) => e.multiSource).length).toBe(multi);
  });

  it("every resource, template read, prompt and endpoint tool output is free of them", async () => {
    const server = createServer({ apiKey: "", baseUrl: "https://www.socialcrawl.dev" }, { legacyTools: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "t", version: "0" });
    await client.connect(a);
    const found: string[] = [];
    const check = (where: string, text: string): void => {
      const id = DISPATCH_ID.exec(text)?.[0];
      if (id) found.push(`${where}: ${id}`);
      const banned = findBanned(text);
      if (banned) found.push(`${where}: banned ${banned}`);
    };
    check("tools/list", JSON.stringify((await client.listTools()).tools));
    for (const r of (await client.listResources()).resources) check(r.uri, ((await client.readResource({ uri: r.uri })).contents[0] as { text: string }).text);
    for (const p of PLATFORMS) check(`platform/${p.slug}`, ((await client.readResource({ uri: `socialcrawl://platform/${p.slug}` })).contents[0] as { text: string }).text);
    for (const e of ENDPOINTS) {
      const id = `${e.platform}/${e.resource}`;
      check(`endpoint/${id}`, ((await client.readResource({ uri: `socialcrawl://endpoint/${id}` })).contents[0] as { text: string }).text);
      const out = await endpointStructured({ apiKey: "", baseUrl: "https://www.socialcrawl.dev" }, { id });
      check(`tool endpoint ${id}`, out.text + JSON.stringify(out.structured));
    }
    for (const p of (await client.listPrompts()).prompts) {
      const args = Object.fromEntries((p.arguments ?? []).map((x) => [x.name, "example"]));
      const res = await client.getPrompt({ name: p.name, arguments: args });
      check(`prompt ${p.name}`, JSON.stringify(res.messages));
    }
    await client.close();
    expect(found).toEqual([]);
  }, 120_000);
});
