// Groq requests route through the same-origin backend proxy (/api/chat)
// so your GROQ_API_KEY stays safely on the server (.env or Cloudflare Worker secret).
window.CHATBOT_CONFIG = {
    groqApiKey: "",
    groqModel: "openai/gpt-oss-20b",
    groqProxyUrl: "/api/chat"
};
