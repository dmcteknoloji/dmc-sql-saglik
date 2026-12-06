// MCP sunucusunu stdio uzerinden baslatip arac cagiran kucuk istemci (testler icin).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const MCP_BETIGI = fileURLToPath(new URL("../mcp/index.js", import.meta.url));

// env: ek ortam degiskenleri. Ortamdaki MSSQL_* degiskenleri temizlenir.
export async function mcpCalistir(env, islem, zamanAsimiMs = 60000) {
  const temiz = { ...process.env };
  for (const k of Object.keys(temiz)) if (k.startsWith("MSSQL_")) delete temiz[k];
  const p = spawn(process.execPath, [MCP_BETIGI], { env: { ...temiz, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  let tampon = "";
  const bekleyen = new Map();
  p.stdout.on("data", (d) => {
    tampon += d;
    let i;
    while ((i = tampon.indexOf("\n")) >= 0) {
      const satir = tampon.slice(0, i); tampon = tampon.slice(i + 1);
      if (!satir.trim()) continue;
      const m = JSON.parse(satir);
      if (m.id && bekleyen.has(m.id)) { bekleyen.get(m.id)(m); bekleyen.delete(m.id); }
    }
  });
  let id = 0;
  const rpc = (method, params) =>
    new Promise((coz, red) => {
      const n = ++id;
      const t = setTimeout(() => red(new Error("MCP zaman asimi: " + method)), zamanAsimiMs);
      bekleyen.set(n, (m) => { clearTimeout(t); coz(m); });
      p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
    });
  try {
    await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } });
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    return await islem({
      araclar: async () => (await rpc("tools/list", {})).result.tools,
      cagir: async (ad) => (await rpc("tools/call", { name: ad, arguments: {} })).result,
    });
  } finally {
    p.kill();
  }
}
