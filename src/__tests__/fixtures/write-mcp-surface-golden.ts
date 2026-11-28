/**
 * Writes mcp-surface-golden.json: the /mcp tool surface as it stood on
 * 28/11/2026, before the /chatgpt endpoint surface was added. Run once with
 * `npx tsx src/__tests__/fixtures/write-mcp-surface-golden.ts`; never rerun to
 * "fix" a failing pin, because the pin exists to catch a breaking change.
 */
import { writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../../server.js";
import { surfaceShape } from "./mcp-surface-shape.js";

const server = createServer({ apiKey: "", baseUrl: "https://www.socialcrawl.dev" }, { legacyTools: false });
const client = new Client({ name: "golden", version: "0" });
const [a, b] = InMemoryTransport.createLinkedPair();
await Promise.all([server.connect(a), client.connect(b)]);
const { tools } = await client.listTools();
writeFileSync(new URL("./mcp-surface-golden.json", import.meta.url), `${JSON.stringify(surfaceShape(tools), null, 2)}\n`);
await client.close();
