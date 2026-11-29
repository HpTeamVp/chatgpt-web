import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import "dotenv/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const ai = new GoogleGenAI();

const systemConfig = {
  maintenance: false,
  model: "gemini-3.8-flash",
  systemInstruction: "Bạn là trợ lý AI thông minh, trả lời ngắn gọn, chính xác bằng tiếng Việt.",
  maxLogs: 50
};

const stats = {
  startTime: new Date().toISOString(),
  totalRequests: 0,
  totalErrors: 0,
  logs: []
};

function requireAdmin(req, res, next) {
  const adminPass = process.env.ADMIN_PASSWORD || "admin123";
  const provided = req.headers["x-admin-password"];
  if (!provided || provided !== adminPass) {
    return res.status(401).json({ error: "Sai mật khẩu Admin!" });
  }
  next();
}

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.post("/api/chat", async (req, res) => {
  if (systemConfig.maintenance) {
    return res.status(503).json({
      error: "Hệ thống đang bảo trì bởi quản trị viên. Vui lòng quay lại sau!"
    });
  }

  const rawMessages = Array.isArray(req.body.messages) ? req.body.messages : null;
  const lastMsg = rawMessages && rawMessages.length ? rawMessages[rawMessages.length - 1] : null;
  const msgFromHistory = lastMsg ? (typeof lastMsg.content === "string" ? lastMsg.content : (lastMsg.file?.name ? "[File: " + lastMsg.file.name + "]" : "")) : "";
  const userMessage = (req.body.message || req.body.prompt || msgFromHistory || "").trim();
  if (!userMessage) {
    return res.status(400).json({ error: "Thiếu nội dung tin nhắn." });
  }

  stats.totalRequests += 1;
  const ip = req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress || "unknown";

  try {
    const response = await ai.models.generateContent({
      model: systemConfig.model,
      contents: rawMessages && rawMessages.length ? rawMessages.filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim()).map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })) : userMessage,
      config: {
        systemInstruction: systemConfig.systemInstruction
      }
    });

    const replyText = response.text || "Không có phản hồi từ AI.";

    stats.logs.unshift({
      time: new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
      ip,
      prompt: userMessage.slice(0, 120),
      reply: replyText.slice(0, 160),
      status: "OK"
    });
    if (stats.logs.length > systemConfig.maxLogs) stats.logs.pop();

    res.json({ reply: replyText, text: replyText });
  } catch (err) {
    stats.totalErrors += 1;
    stats.logs.unshift({
      time: new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
      ip,
      prompt: userMessage.slice(0, 120),
      reply: err.message,
      status: "ERROR"
    });
    if (stats.logs.length > systemConfig.maxLogs) stats.logs.pop();

    res.status(500).json({ error: "Lỗi gọi Gemini API: " + err.message });
  }
});

app.get("/api/admin/dashboard", requireAdmin, (req, res) => {
  res.json({
    config: systemConfig,
    stats: {
      startTime: stats.startTime,
      totalRequests: stats.totalRequests,
      totalErrors: stats.totalErrors,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      logs: stats.logs
    }
  });
});

app.post("/api/admin/config", requireAdmin, (req, res) => {
  const { maintenance, model, systemInstruction } = req.body;
  if (typeof maintenance === "boolean") systemConfig.maintenance = maintenance;
  if (typeof model === "string" && model.trim()) systemConfig.model = model.trim();
  if (typeof systemInstruction === "string") systemConfig.systemInstruction = systemInstruction;
  res.json({ success: true, config: systemConfig });
});

app.post("/api/admin/clear-logs", requireAdmin, (req, res) => {
  stats.logs = [];
  res.json({ success: true });
});

app.listen(PORT, () => {
  console.log(`Server đang chạy tại cổng ${PORT}`);
});
