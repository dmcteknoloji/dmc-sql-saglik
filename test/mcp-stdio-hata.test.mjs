// Gercek MCP sureci: ulasilamayan sunucuda arac hatasi, izin hatasi gibi sunulmamali.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const mcpDir = path.join(dir, "..", "mcp");
const require = createRequire(mcpDir + "/");

test("kapali portta sunucu_sagligi baglanti hatasi doner, VIEW SERVER STATE onermez", { timeout: 60000 }, async () => {
  const { Client } = await import(pathToFileURL(require.resolve("@modelcontextprotocol/sdk/client/index.js")).href);
  const { StdioClientTransport } = await import(pathToFileURL(require.resolve("@modelcontextprotocol/sdk/client/stdio.js")).href);
  const t = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(mcpDir, "index.js")],
    env: { PATH: process.env.PATH, MSSQL_SERVER: "127.0.0.1", MSSQL_PORT: "1", MSSQL_USER: "x", MSSQL_PASSWORD: "x" }, // parola-kapisi: sahte
    stderr: "ignore",
  });
  const c = new Client({ name: "test", version: "0" }, {});
  await c.connect(t);
  try {
    const r = await c.callTool({ name: "sunucu_sagligi", arguments: {} });
    assert.equal(r.isError, true);
    assert.doesNotMatch(r.content[0].text, /VIEW SERVER/);
    assert.match(r.content[0].text, /izin hatasi gibi gorunmuyor/);
  } finally {
    await c.close();
  }
});
