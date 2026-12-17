const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");

const ROOT_DIR = __dirname;

function loadEnvFile() {
    const envPath = path.join(ROOT_DIR, ".env");
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const idx = line.indexOf("=");
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
        if (key && !(key in process.env)) {
            process.env[key] = val;
        }
    }
}

loadEnvFile();

const PORT = Number(process.env.PORT) || 8000;
const GROQ_API_KEY = (process.env.GROQ_API_KEY || "").trim();
const GROQ_MODEL = (process.env.GROQ_MODEL || "openai/gpt-oss-20b").trim();

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".ico": "image/x-icon"
};

const CSP = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://unpkg.com https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://fonts.googleapis.com",
    "font-src 'self' data: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://fonts.gstatic.com",
    "img-src 'self' data: https://img.icons8.com https://upload.wikimedia.org https://cdn.dribbble.com https://images.pexels.com https://img.freepik.com",
    "connect-src 'self' https://api.groq.com",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://api.emailjs.com"
].join("; ");

function setSecurityHeaders(res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", CSP);
}

function sendJson(res, status, data) {
    setSecurityHeaders(res);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data));
}

function isBlockedPath(relPath) {
    const normalized = relPath.replace(/\\/g, "/");
    const segments = normalized.split("/").filter(Boolean);
    if (segments.some(seg => seg.startsWith("."))) return true;
    if (normalized === "/server.js" || normalized === "/_headers" || normalized === "/contact-submissions.jsonl" || normalized.startsWith("/cloudflare-worker/")) {
        return true;
    }
    return false;
}

function readJsonBody(req, maxBytes = 32768) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on("data", chunk => {
            size += chunk.length;
            if (size > maxBytes) {
                reject(new Error("Payload too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
            } catch {
                reject(new Error("Invalid JSON"));
            }
        });
        req.on("error", reject);
    });
}

async function handleChatProxy(req, res) {
    if (!GROQ_API_KEY) {
        return sendJson(res, 503, { error: "GROQ_API_KEY is not configured on the server" });
    }

    let body;
    try {
        body = await readJsonBody(req);
    } catch (err) {
        return sendJson(res, 400, { error: err.message });
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 20) {
        return sendJson(res, 400, { error: "messages must be a non-empty array (max 20)" });
    }

    const sanitizedMessages = [];
    for (const m of body.messages) {
        if (!m || typeof m.role !== "string" || typeof m.content !== "string") {
            return sendJson(res, 400, { error: "Invalid message format" });
        }
        if (!["system", "user", "assistant"].includes(m.role)) {
            return sendJson(res, 400, { error: "Invalid message role" });
        }
        sanitizedMessages.push({ role: m.role, content: m.content.slice(0, 6000) });
    }

    const useStream = body.stream !== false;
    try {
        const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${GROQ_API_KEY}`
            },
            body: JSON.stringify({
                model: typeof body.model === "string" && body.model.trim() ? body.model.trim() : GROQ_MODEL,
                messages: sanitizedMessages,
                temperature: 0.6,
                max_tokens: 500,
                stream: useStream
            })
        });

        if (!upstream.ok || !upstream.body) {
            const errText = await upstream.text().catch(() => "Upstream error");
            return sendJson(res, upstream.status || 502, { error: errText });
        }

        setSecurityHeaders(res);
        res.writeHead(200, {
            "Content-Type": useStream ? "text/event-stream; charset=utf-8" : "application/json; charset=utf-8",
            "Cache-Control": "no-cache, no-store"
        });
        Readable.fromWeb(upstream.body).pipe(res);
    } catch (err) {
        return sendJson(res, 502, { error: "Failed to contact Groq API" });
    }
}

function handleStatic(req, res, urlPath) {
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(urlPath);
    } catch {
        setSecurityHeaders(res);
        res.writeHead(400);
        return res.end("Bad Request");
    }

    if (isBlockedPath(decodedPath)) {
        setSecurityHeaders(res);
        res.writeHead(404);
        return res.end("Not Found");
    }

    let filePath = path.resolve(ROOT_DIR, "." + decodedPath);
    if (!filePath.startsWith(ROOT_DIR)) {
        setSecurityHeaders(res);
        res.writeHead(403);
        return res.end("Forbidden");
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        const notFoundPage = path.join(ROOT_DIR, "404.html");
        setSecurityHeaders(res);
        if (fs.existsSync(notFoundPage)) {
            res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
            return fs.createReadStream(notFoundPage).pipe(res);
        }
        res.writeHead(404);
        return res.end("Not Found");
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    setSecurityHeaders(res);
    res.writeHead(200, { "Content-Type": contentType });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath).pipe(res);
}

async function handleContactSubmission(req, res) {
    let body;
    try {
        body = await readJsonBody(req, 16384);
    } catch (err) {
        return sendJson(res, 400, { error: err.message });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!name || name.length < 2 || name.length > 60 || !/^[a-zA-Z][a-zA-Z\s.'-]{1,59}$/.test(name)) {
        return sendJson(res, 400, { error: "Please enter a valid name (2–60 letters)." });
    }
    if (!email || email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return sendJson(res, 400, { error: "Please enter a valid email address." });
    }
    if (phone) {
        const digits = phone.replace(/[\s()-]/g, "");
        if (!/^\+?\d{10,15}$/.test(digits)) {
            return sendJson(res, 400, { error: "Please enter a valid phone number (10–15 digits)." });
        }
    }
    const wordCount = message ? message.split(/\s+/).filter(Boolean).length : 0;
    if (!message || wordCount < 3) {
        return sendJson(res, 400, { error: "Please enter a message with more than 2 words." });
    }
    if (message.length > 1000) {
        return sendJson(res, 400, { error: "Message must not exceed 1000 characters." });
    }

    const entry = {
        timestamp: new Date().toISOString(),
        name,
        email,
        phone,
        message
    };

    try {
        fs.appendFileSync(path.join(ROOT_DIR, "contact-submissions.jsonl"), JSON.stringify(entry) + "\n", "utf8");
    } catch {
        return sendJson(res, 500, { error: "Failed to save your message. Please try again." });
    }

    return sendJson(res, 200, {
        ok: true,
        message: "Thank you for contacting Vicky Singh! We will get back to you soon."
    });
}

const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = reqUrl.pathname;

    if (pathname === "/api/health" && req.method === "GET") {
        return sendJson(res, 200, { ok: true, groqConfigured: Boolean(GROQ_API_KEY) });
    }

    if (pathname === "/api/contact") {
        if (req.method === "POST") {
            return handleContactSubmission(req, res);
        }
        return sendJson(res, 405, { error: "Method Not Allowed" });
    }

    if (pathname === "/api/chat") {
        if (req.method === "POST") {
            return handleChatProxy(req, res);
        }
        return sendJson(res, 405, { error: "Method Not Allowed" });
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
        setSecurityHeaders(res);
        res.writeHead(405);
        return res.end("Method Not Allowed");
    }

    return handleStatic(req, res, pathname);
});

server.listen(PORT, () => {
    console.log(`Secure portfolio server listening on http://localhost:${PORT}`);
});
