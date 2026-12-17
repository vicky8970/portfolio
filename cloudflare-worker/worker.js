// Cloudflare Worker / Pages Function proxy for Groq LLM chat
// Store your key safely with: wrangler secret put GROQ_API_KEY
export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const origin = request.headers.get("Origin") || "*";
        const corsHeaders = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
        };

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: corsHeaders });
        }

        if (url.pathname === "/api/health" && request.method === "GET") {
            return new Response(JSON.stringify({ ok: true, groqConfigured: Boolean(env.GROQ_API_KEY) }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        if (request.method !== "POST") {
            return new Response(JSON.stringify({ error: "Method Not Allowed" }), {
                status: 405,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        if (!env.GROQ_API_KEY) {
            return new Response(JSON.stringify({ error: "GROQ_API_KEY secret missing" }), {
                status: 503,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        let body;
        try {
            body = await request.json();
        } catch {
            return new Response(JSON.stringify({ error: "Invalid JSON" }), {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 20) {
            return new Response(JSON.stringify({ error: "Invalid messages array" }), {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${env.GROQ_API_KEY}`
            },
            body: JSON.stringify({
                model: body.model || "openai/gpt-oss-20b",
                messages: body.messages,
                temperature: 0.6,
                max_tokens: 500,
                stream: body.stream !== false
            })
        });

        return new Response(upstream.body, {
            status: upstream.status,
            headers: {
                ...corsHeaders,
                "Content-Type": upstream.headers.get("Content-Type") || "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache"
            }
        });
    }
};
