import http from "node:http";
import { readFile } from "node:fs/promises";

const MODEL = process.env.MODEL || "openai/gpt-oss-20b";
const SYSTEM = { role: "system", content: "You are a friendly assistant. Keep answers short." };

export function createServer({ apiKey = process.env.GROQ_API_KEY, fetchFn = fetch } = {}) {
  let count = 0;
  let windowStart = Date.now();

  return http.createServer(async (req, res) => {
    const send = (status, body, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(type === "application/json" ? JSON.stringify(body) : body);
    };

    try {
      if (req.method === "GET" && req.url === "/") {
        const page = await readFile(new URL("./index.html", import.meta.url));
        return send(200, page, "text/html; charset=utf-8");
      }
      if (req.method === "GET" && req.url === "/health") return send(200, { ok: true });
      if (req.method !== "POST" || req.url !== "/chat") return send(404, { error: "Not found" });

      // Shared limit so strangers cannot use up your free quota quickly
      if (Date.now() - windowStart > 60_000) { count = 0; windowStart = Date.now(); }
      if (++count > 20) return send(429, { error: "Too many messages. Wait a minute." });

      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 100_000) return send(413, { error: "Message too long" });
      }

      let history;
      try { history = JSON.parse(raw).messages; } catch { return send(400, { error: "Bad JSON" }); }
      const valid = Array.isArray(history) && history.length > 0 && history.every(
        (m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string"
      );
      if (!valid) return send(400, { error: "Invalid messages" });
      if (!apiKey) return send(500, { error: "GROQ_API_KEY is not set" });

      const messages = [SYSTEM, ...history.slice(-10).map(({ role, content }) => ({ role, content }))];
      const ai = await fetchFn("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: MODEL, messages }),
      });
      const data = await ai.json();
      if (!ai.ok) {
        console.error("AI error:", ai.status, data.error?.message);
        return send(502, { error: "AI service error. Check the server logs." });
      }
      send(200, { reply: data.choices[0].message.content });
    } catch (err) {
      console.error(err);
      send(500, { error: "Server error" });
    }
  });
}

if (process.argv[1]?.endsWith("server.mjs")) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, "0.0.0.0", () => console.log(`Running on port ${port}`));
}
