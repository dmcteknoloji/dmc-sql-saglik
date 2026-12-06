// Duman testinin kendisini sinamak icin sahte MCP sunucusu.
// SAHTE_MOD: saglikli-gorunen | az-arac | cokme
import readline from "node:readline";
const mod = process.env.SAHTE_MOD || "saglikli-gorunen";
const sayi = mod === "az-arac" ? 17 : 18;
const araclar = Array.from({ length: sayi }, (_, i) => ({ name: i === 0 ? "tam_teshis" : "arac_" + i, description: "x", inputSchema: { type: "object" } }));
const yaz = (o) => process.stdout.write(JSON.stringify(o) + "\n");
readline.createInterface({ input: process.stdin }).on("line", (s) => {
  const m = JSON.parse(s);
  if (m.id === undefined) return;
  if (m.method === "initialize") return yaz({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "mssql-health", version: "0" } } });
  if (m.method === "tools/list") return yaz({ jsonrpc: "2.0", id: m.id, result: { tools: araclar } });
  if (m.method === "tools/call") {
    if (mod === "cokme") process.exit(1);
    return yaz({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "### Saglik Karnesi\nBelirgin bir sorun bulunmadi.\nOzet: 0 kritik, 0 uyari." }] } });
  }
});
