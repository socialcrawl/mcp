import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MCP_LISTINGS } from "../listings.js";

/**
 * The Official MCP Registry entry (server.json), handoff sheet A12 of
 * 30/11/2026: the store one-liner within the Registry's 100 characters, the
 * per-listing remote, the key header kept as an optional alternative to the
 * OAuth sign-in, and a release workflow that never fails red on a Registry
 * name its GitHub sign-in cannot publish.
 */

interface ServerJson {
  name: string;
  description: string;
  repository: { url: string; source: string };
  remotes: Array<{ type: string; url: string; headers?: Array<{ name: string; description: string; isRequired: boolean; isSecret: boolean }> }>;
  packages: Array<{ environmentVariables: Array<{ name: string; description: string }> }>;
}
const server = JSON.parse(readFileSync(new URL("../../server.json", import.meta.url), "utf8")) as ServerJson;
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { mcpName: string; repository: { url: string } };
const workflow = readFileSync(new URL("../../.github/workflows/publish.yml", import.meta.url), "utf8");

describe("MCP Registry entry (A12)", () => {
  it("describes the server with the store one-liner, cut to the Registry's 100 characters", () => {
    // listing-text.ts oneLiner: "Read public posts, comments, profiles and transcripts across social
    // platforms, find creators, and search a topic everywhere, from one sign-in." (141 characters)
    expect(server.description).toBe("Read public posts, comments, profiles and transcripts across social platforms, from one sign-in.");
    expect(server.description.length).toBeLessThanOrEqual(100);
  });

  it("points the remote at the registry listing, which has its own OAuth resource", () => {
    expect(server.remotes).toHaveLength(1);
    expect(server.remotes[0]!.url).toBe("https://mcp.socialcrawl.dev/mcp/registry");
    expect(MCP_LISTINGS).toContain("registry");
  });

  it("keeps the API key header, optional, beside the OAuth sign-in", () => {
    const auth = server.remotes[0]!.headers?.find((h) => h.name === "Authorization");
    expect(auth).toMatchObject({ isRequired: false, isSecret: true });
    expect(auth!.description).toMatch(/sign in/);
  });

  it("states the free credits without promising that no card is ever asked for", () => {
    const texts = [...(server.remotes[0]!.headers ?? []).map((h) => h.description), ...server.packages.flatMap((p) => p.environmentVariables.map((v) => v.description))];
    for (const t of texts) {
      expect(t).not.toMatch(/no credit card/i);
      expect(t).toMatch(/100 free credits/);
    }
  });

  it("links the repository this server is released from", () => {
    expect(server.repository).toEqual({ url: "https://github.com/socialcrawl/mcp", source: "github" });
    expect(pkg.repository.url).toBe("git+https://github.com/socialcrawl/mcp.git");
  });

  it("is named under the repository owner's namespace, so CI publishes it, and npm's mcpName matches (owner's decision, 30/11/2026)", () => {
    // The Registry checks that the npm package's mcpName equals the server
    // name, so the two move together, before 2.5.0 reaches npm.
    expect(server.name).toBe("io.github.socialcrawl/socialcrawl");
    expect(pkg.mcpName).toBe(server.name);
    expect(server.name.startsWith(`io.github.${server.repository.url.split("/")[3]}/`)).toBe(true);
  });

  it("publishes to the Registry from CI only when GitHub's sign-in can publish that name", () => {
    expect(workflow).toMatch(/io\.github\.\$\{\{ github\.repository_owner \}\}\//);
    for (const step of ["Install mcp-publisher", "Authenticate to MCP Registry", "Publish to MCP Registry"]) {
      const block = workflow.slice(workflow.indexOf(`- name: ${step}`));
      expect(block.slice(0, block.indexOf("run:")), step).toMatch(/steps\.registry\.outputs\.publish == 'true'/);
    }
  });
});

/**
 * Run 46430543239 (30/11/2026) published 2.5.0 to npm, then its Registry step
 * failed 400 because npm did not serve 2.5.0 yet. Every step was gated on
 * "this version is not on npm", so a re-run skipped the Registry too and the
 * entry was left for a hand publish. The Registry is now checked on its own.
 */
describe("release workflow: the Registry half runs on its own", () => {
  const stepNames = [...workflow.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1]!.trim());
  const step = (name: string): string => {
    const start = workflow.indexOf(`- name: ${name}\n`);
    expect(start, name).toBeGreaterThan(-1);
    const next = workflow.indexOf("\n      - ", start + 1);
    return workflow.slice(start, next === -1 ? undefined : next);
  };
  const condition = (name: string): string => step(name).split("\n").find((l) => l.trim().startsWith("if:")) ?? "";

  it("asks the Registry whether this name and version exist, whatever npm has", () => {
    const check = step("Check the MCP Registry");
    expect(check).toMatch(/id: registry/);
    expect(condition("Check the MCP Registry")).toBe("");
    expect(check).toMatch(/https:\/\/registry\.modelcontextprotocol\.io\/v0\/servers\/\$\w+\/versions\/\$VERSION/);
    expect(check).toMatch(/encodeURIComponent/);
  });

  it("publishes on a 404, skips on a 200, and stops on any other answer instead of guessing", () => {
    const check = step("Check the MCP Registry");
    expect(check).toMatch(/200\)[^\n]*publish=false/);
    expect(check).toMatch(/404\)[^\n]*publish=true/);
    expect(check).toMatch(/\*\)[\s\S]*exit 1/);
  });

  it("still skips a name outside the repository owner's namespace before asking", () => {
    const check = step("Check the MCP Registry");
    expect(check.indexOf("io.github.${{ github.repository_owner }}/")).toBeLessThan(check.indexOf("registry.modelcontextprotocol.io"));
  });

  it("waits for npm to serve the version before the Registry publish, which checks the package", () => {
    const wait = step("Wait for npm to serve this version");
    expect(condition("Wait for npm to serve this version")).toMatch(/steps\.registry\.outputs\.publish == 'true'/);
    expect(wait).toMatch(/npm view "\$NAME@\$VERSION" version/);
    expect(wait).toMatch(/sleep \d+/);
    expect(wait).toMatch(/exit 1/);
    const at = (n: string) => stepNames.indexOf(n);
    expect(at("Publish to npm")).toBeLessThan(at("Wait for npm to serve this version"));
    expect(at("Wait for npm to serve this version")).toBeLessThan(at("Publish to MCP Registry"));
  });

  it("gates the Registry steps on the Registry check alone, and the npm steps on the npm check", () => {
    for (const n of ["Install mcp-publisher", "Authenticate to MCP Registry", "Publish to MCP Registry"]) {
      expect(condition(n), n).not.toMatch(/steps\.check\./);
    }
    for (const n of ["Install dependencies", "Run tests", "Build", "Publish to npm"]) {
      expect(condition(n), n).toMatch(/steps\.check\.outputs\.publish == 'true'/);
    }
  });

  it("reads the Registry version from server.json, which must match package.json", () => {
    const pkgVersion = (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
    const serverJson = JSON.parse(readFileSync(new URL("../../server.json", import.meta.url), "utf8")) as { version: string; packages: Array<{ version: string }> };
    expect(serverJson.version).toBe(pkgVersion);
    expect(serverJson.packages[0]!.version).toBe(pkgVersion);
    expect(step("Check the MCP Registry")).toMatch(/require\('\.\/server\.json'\)\.version/);
  });
});
