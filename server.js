import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static("public"));

app.post("/api/chat", async (req, res) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.includes("dán_gemini_api_key")) {
      return res.status(500).json({
        error: "Chưa cấu hình GEMINI_API_KEY trong file .env."
      });
    }

    const { messages } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Tin nhắn không hợp lệ." });
    }

    const cleanMessages = messages
      .filter(
        (m) =>
          (m.role === "user" || m.role === "assistant") &&
          ((typeof m.content === "string" && m.content.trim().length > 0) ||
            (m.file && typeof m.file.name === "string"))
      )
      .slice(-10);

    const contents = cleanMessages.map((m) => {
      let textPart = (m.content || "").trim();

      if (m.file && m.role === "user") {
        if (m.file.isText && typeof m.file.textContent === "string") {
          const trimmedFile = m.file.textContent.slice(0, 25000);
          textPart =
            `${textPart ? textPart + "\n\n" : ""}` +
            `[File đính kèm: ${m.file.name}]\n\`\`\`\n${trimmedFile}\n\`\`\``;
        } else {
          textPart =
            `${textPart ? textPart + "\n\n" : ""}` +
            `[Người dùng đã đính kèm file: ${m.file.name} (${m.file.size || 0} bytes), nhưng đây là file không phải dạng văn bản thuần nên chưa đọc trực tiếp nội dung.]`;
        }
      }

      return {
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: textPart || "Xin chào" }]
      };
    });

    const model = "gemini-3.5-flash-lite";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: "Trả lời rõ ràng, thân thiện bằng tiếng Việt. Khi viết code, luôn đặt trong khối ```ngôn_ngữ ... ```."
            }
          ]
        },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || "Lỗi khi gọi Gemini API."
      });
    }

    const parts = data.candidates?.[0]?.content?.parts || [];
    const reply =
      parts
        .map((p) => p.text || "")
        .join("")
        .trim() || "Không có phản hồi.";

    res.json({ reply });
  } catch (err) {
    if (err.name === "AbortError") {
      return res.status(504).json({
        error: "Phản hồi quá lâu (quá 20s). Thử gửi lại nhé."
      });
    }
    console.error("Server error:", err);
    res.status(500).json({ error: "Lỗi kết nối từ server tới API." });
  } finally {
    clearTimeout(timer);
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server chạy tại: http://localhost:${PORT}`);
});
