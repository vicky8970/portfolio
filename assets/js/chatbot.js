// Portfolio AI Assistant Chatbot (Server-side Groq LLM + Visual Cards + Strict Scope)
(function () {
    const LEGACY_STORAGE_KEY = "vicky_groq_api_key";
    const REFUSAL_MSG = "Sorry, I can only answer questions about **Vicky Singh** — his bio, skills, projects, experience, education, resume, or contact details. Please ask something about Vicky!";

    function initPortfolioChatbot() {
        const wrapper = document.getElementById("portfolio-chatbot");
        const toggleBtn = document.getElementById("chatbot-toggle");
        const closeBtn = document.getElementById("chatbot-close");
        const chatWindow = document.getElementById("chatbot-window");
        const messagesEl = document.getElementById("chatbot-messages");
        const form = document.getElementById("chatbot-form");
        const input = document.getElementById("chatbot-input");
        const modeLabel = document.getElementById("chatbot-mode-label");

        if (!wrapper || !toggleBtn || !chatWindow || !messagesEl || !form || !input) return;
        if (wrapper.dataset.initialized === "true") return;
        wrapper.dataset.initialized = "true";

        try {
            localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch (_) {}

        const chatHistory = [];
        let isBusy = false;
        let serverGroqReady = false;

        function getLiveData() {
            const shared = window.__portfolioData || {};
            return {
                skills: Array.isArray(shared.skills) ? shared.skills : [],
                projects: Array.isArray(shared.projects) ? shared.projects : []
            };
        }

        function getProxyConfig() {
            const cfg = window.CHATBOT_CONFIG || {};
            return {
                model: cfg.groqModel || "openai/gpt-oss-20b",
                proxyUrl: (cfg.groqProxyUrl || "/api/chat").trim()
            };
        }

        function updateModeLabel() {
            if (!modeLabel) return;
            modeLabel.textContent = serverGroqReady ? "Groq AI • Online" : "Online";
        }

        function checkServerProxy() {
            const { proxyUrl } = getProxyConfig();
            if (!proxyUrl) return Promise.resolve();
            const healthUrl = proxyUrl.replace(/\/chat\/?$/, "/health");
            return fetch(healthUrl, { method: "GET" })
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                    if (data && data.groqConfigured) {
                        serverGroqReady = true;
                        updateModeLabel();
                    }
                })
                .catch(() => {});
        }

        function escapeHtml(str) {
            return String(str)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        }

        function safeUrl(url, fallback = "#") {
            try {
                const parsed = new URL(String(url), window.location.origin);
                if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:" || parsed.protocol === "tel:") {
                    return parsed.href;
                }
                return fallback;
            } catch (_) {
                return fallback;
            }
        }

        function formatInlineMarkdown(escapedLine) {
            let line = escapedLine;
            line = line.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
            line = line.replace(/(^|[\s(>])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
            line = line.replace(/`([^`]+)`/g, "<code>$1</code>");
            line = line.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
            return line;
        }

        function formatBotMarkdown(rawText) {
            const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
            const htmlParts = [];
            let listType = null;

            function closeList() {
                if (listType) {
                    htmlParts.push(`</${listType}>`);
                    listType = null;
                }
            }

            for (let i = 0; i < lines.length; i++) {
                const trimmed = lines[i].trim();
                if (!trimmed) {
                    closeList();
                    continue;
                }

                // Skip markdown separator rows like |---|---|
                if (/^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)) {
                    continue;
                }

                // Convert markdown table row into a clean bullet item
                if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
                    const cells = trimmed.slice(1, -1).split("|").map(c => c.trim()).filter(Boolean);
                    if (cells.length && !cells.every(c => /^(role|company|dates|project|name|skill)$/i.test(c))) {
                        if (listType !== "ul") {
                            closeList();
                            listType = "ul";
                            htmlParts.push("<ul>");
                        }
                        const formatted = cells.map((c, idx) => idx === 0 ? `<strong>${formatInlineMarkdown(escapeHtml(c))}</strong>` : formatInlineMarkdown(escapeHtml(c))).join(" — ");
                        htmlParts.push(`<li>${formatted}</li>`);
                    }
                    continue;
                }

                const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
                if (headingMatch) {
                    closeList();
                    htmlParts.push(`<h5 class="chatbot-heading">${formatInlineMarkdown(escapeHtml(headingMatch[1]))}</h5>`);
                    continue;
                }

                const ulMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
                if (ulMatch) {
                    if (listType !== "ul") {
                        closeList();
                        listType = "ul";
                        htmlParts.push("<ul>");
                    }
                    htmlParts.push(`<li>${formatInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
                    continue;
                }

                const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
                if (olMatch) {
                    if (listType !== "ol") {
                        closeList();
                        listType = "ol";
                        htmlParts.push("<ol>");
                    }
                    htmlParts.push(`<li>${formatInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
                    continue;
                }

                closeList();
                htmlParts.push(`<p>${formatInlineMarkdown(escapeHtml(trimmed))}</p>`);
            }

            closeList();
            return htmlParts.join("");
        }

        function buildSystemPrompt() {
            const { skills, projects } = getLiveData();
            const projectList = projects.length
                ? projects.map((p, i) => `${i + 1}. ${p.name}: ${p.desc} | Live: ${p.links.view} | Code: ${p.links.code || "Private (contact Vicky Singh at +91 8287149587)"}`).join("\n")
                : "1. MRDX Regulatory (https://mrdxregulatory.com/)\n2. Travel Agency Portal (https://trip.hebrewtourguidetokyo.com/login)\n3. MimshakUp EdTech (https://opatur.co.il/)\n4. LeadScraper Dashboard (https://lead-scraper-dashboard.pages.dev/)\n5. ExtraCast Platform (https://extracast-platform.pages.dev/)\n6. Navoto Prompt Bank (https://navoprompt-platform.pages.dev/)";
            const skillsList = skills.length
                ? skills.map(s => s.name).join(", ")
                : "ReactJS, NodeJS, Android, TailwindCSS, Bootstrap, HTML5, CSS3, JavaScript, PHP, Python, MySQL, PostgreSQL, AWS, Cloudflare, Netlify, GitHub, AI, RAG";

            return `You are Vicky's AI Portfolio Assistant on Vicky Singh's personal portfolio website.

STRICT SCOPE RULE:
- You MUST ONLY answer questions about Vicky Singh (his bio, skills, projects, work experience, education, resume, hiring/services, and contact details) or brief friendly greetings/thanks.
- If the user asks ANYTHING unrelated to Vicky Singh (such as weather, general coding tutorials, math, trivia, news, recipes, jokes, politics, or other people), DO NOT answer it. Reply ONLY with:
"Sorry, I can only tell you about Vicky Singh — his skills, projects, experience, education, resume, or contact details. Please ask something about Vicky!"

FORMATTING RULES:
- NEVER use Markdown tables (no | col | syntax).
- Use clean headings (### Title), short bullet lists (- Item), and **bold** labels.
- Keep responses concise, friendly, and easy to scan.

VICKY SINGH PROFILE:
- Name: Vicky Singh
- Role: Full Stack Developer (1+ year of experience)
- Location: Delhi, India - 110044
- Phone: +91 8287149587
- Email: vicky04804@gmail.com
- Resume: https://plum-merilyn-70.tiiny.site
- Bio: Building and shipping real-time, production-grade web applications using React.js, Next.js, Node.js, and Cloudflare Workers. Skilled in CI/CD pipelines, AI-driven workflows (Cursor AI, Antigravity AI), RAG, and delivering scalable dashboards and enterprise platforms.
- Skills: ${skillsList}
- Experience:
  - Full Stack Developer at Navoto Pvt. Ltd. (Aug 2025 - Present)
  - Web Developer Intern at Ananta Business Services (Sep 2024 - Mar 2025)
  - Frontend Developer (Self Employed, Feb 2023 - Aug 2024)
  - Web Development & SEO Intern at Bharat Intern (March 2024 - April 2024)
  - Website Developer Intern at The Spark Foundation (Dec 2023 - Jan 2024)
  - Mobile Application Developer Intern at CodSoft (April 2021 - May 2021)
- Education:
  - Bachelor of Computer Application (BCA) — Don Bosco Institute of Technology, IPU (2022–2025)
  - HSC Commerce & Informatic Practices — Govt. Boys Sr. Sec. School No.2, CBSE (2020–2022)
- Projects:
${projectList}

Note: For source code of the 6 featured private projects, instruct visitors to contact Vicky Singh at +91 8287149587 or vicky04804@gmail.com.`;
        }

        function isClearlyOffTopic(query) {
            const q = query.toLowerCase().trim();
            if (!q) return false;
            const portfolioKeywords = [
                "vicky", "singh", "you", "your", "him", "his", "he", "about", "bio", "who",
                "project", "work", "portfolio", "built", "made", "app", "site", "website",
                "skill", "tech", "stack", "react", "node", "next", "cloudflare", "tailwind",
                "python", "php", "mysql", "postgres", "aws", "netlify", "github", "ai", "rag",
                "experience", "company", "job", "intern", "navoto", "ananta", "bharat", "spark", "codsoft",
                "education", "college", "school", "degree", "bca", "study", "don bosco",
                "resume", "cv", "contact", "phone", "number", "call", "email", "mail", "hire",
                "freelance", "price", "cost", "code", "source", "location", "delhi", "india",
                "mrdx", "regulatory", "travel", "trip", "tokyo", "mimshak", "opatur",
                "leadscraper", "scraper", "extracast", "prompt", "dhanvantri", "tic", "portal", "flipkart", "amazon",
                "hi", "hello", "hey", "namaste", "hii", "thanks", "thank", "bye", "ok", "good"
            ];
            if (portfolioKeywords.some(kw => q.includes(kw))) return false;
            if (chatHistory.length > 0 && q.split(/\s+/).length <= 4) return false;
            return true;
        }

        function attachVisualCards(botBubble, query, replyText) {
            if (!botBubble || botBubble.querySelector(".chatbot-visuals")) return;
            const qTrim = query.trim();
            if (/^(hi|hello|hey|hii|helo|namaste|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|bye|ok|okay|nice|cool|great)\b[!.,\s]*$/i.test(qTrim)) {
                return;
            }
            const combined = `${query} ${replyText}`.toLowerCase();
            if (combined.includes("sorry, i can only")) return;

            const { skills, projects } = getLiveData();
            const visuals = document.createElement("div");
            visuals.className = "chatbot-visuals";

            // 1. Profile card when asking about Vicky / About / Contact / Resume
            if (/\b(about|who|vicky|bio|contact|hire|phone|email|resume)\b/i.test(query) ||
                /\b(full stack developer|delhi, india|\+91 8287149587)\b/i.test(replyText)) {
                const profileCard = document.createElement("div");
                profileCard.className = "chatbot-profile-card";
                profileCard.innerHTML = `
                    <img src="./assets/images/vicky-avatar.png" alt="Vicky Singh">
                    <div>
                        <strong>Vicky Singh</strong>
                        <span>Full Stack Developer • Delhi, India</span>
                        <span>+91 8287149587 • vicky04804@gmail.com</span>
                    </div>`;
                visuals.appendChild(profileCard);
            }

            // 2. Project thumbnail cards when asking about projects or a specific project
            const matchedProjects = projects.filter(p => {
                const nameL = p.name.toLowerCase();
                if (nameL === "portfolio") {
                    return /\b(portfolio project|codsoft)\b/.test(combined);
                }
                return combined.includes(nameL) ||
                    (nameL.includes("mrdx") && (combined.includes("mrdx") || combined.includes("regulatory"))) ||
                    (nameL.includes("travel") && (combined.includes("travel") || combined.includes("trip"))) ||
                    (nameL.includes("mimshak") && (combined.includes("mimshak") || combined.includes("opatur"))) ||
                    (nameL.includes("leadscraper") && (combined.includes("leadscraper") || combined.includes("lead"))) ||
                    (nameL.includes("extracast") && combined.includes("extracast")) ||
                    (nameL.includes("navoto") && combined.includes("prompt"));
            });

            let cardsToShow = matchedProjects;
            if (cardsToShow.length === 0 && /\b(project|projects|work|works|built|made|apps|websites)\b/i.test(query) && !/\b(work\s+experience|experience|intern|company|job)\b/i.test(query)) {
                cardsToShow = projects.slice(0, 3);
            }

            if (cardsToShow.length > 0) {
                const grid = document.createElement("div");
                grid.className = "chatbot-project-cards";
                cardsToShow.slice(0, 4).forEach(p => {
                    const name = escapeHtml(p.name);
                    const imgName = encodeURIComponent(p.image);
                    const liveUrl = safeUrl(p.links && p.links.view);
                    const card = document.createElement("div");
                    card.className = "chatbot-project-card";
                    card.innerHTML = `
                        <img src="/assets/images/projects/${imgName}.png" alt="${name} preview" loading="lazy">
                        <div class="chatbot-project-card-body">
                            <strong>${name}</strong>
                            <a href="${liveUrl}" target="_blank" rel="noopener noreferrer">View Live</a>
                        </div>`;
                    grid.appendChild(card);
                });
                visuals.appendChild(grid);
            }

            // 3. Skill icon pills when asking about skills / tech stack
            if (/\b(skill|skills|tech|stack|technologies|abilities)\b/i.test(query) && skills.length > 0) {
                const pills = document.createElement("div");
                pills.className = "chatbot-skill-pills";
                skills.slice(0, 10).forEach(s => {
                    const pill = document.createElement("span");
                    pill.className = "chatbot-skill-pill";
                    pill.innerHTML = `<img src="${safeUrl(s.icon, "")}" alt="${escapeHtml(s.name)}"><span>${escapeHtml(s.name)}</span>`;
                    pills.appendChild(pill);
                });
                visuals.appendChild(pills);
            }

            if (visuals.children.length > 0) {
                botBubble.appendChild(visuals);
                messagesEl.scrollTop = messagesEl.scrollHeight;
            }
        }

        function appendMessage(html, sender) {
            const msg = document.createElement("div");
            msg.className = `chatbot-msg ${sender}`;
            msg.innerHTML = html;
            messagesEl.appendChild(msg);
            messagesEl.scrollTop = messagesEl.scrollHeight;
            return msg;
        }

        function buildLocalReply(query) {
            const q = query.toLowerCase().trim();
            const { skills, projects } = getLiveData();

            if (isClearlyOffTopic(query)) {
                return REFUSAL_MSG;
            }

            const matchedProject = projects.find(p => {
                const nameL = p.name.toLowerCase();
                return q.includes(nameL) ||
                    (nameL.includes("mrdx") && (q.includes("mrdx") || q.includes("regulatory") || q.includes("bis"))) ||
                    (nameL.includes("travel") && (q.includes("travel") || q.includes("trip") || q.includes("tokyo"))) ||
                    (nameL.includes("mimshak") && (q.includes("mimshak") || q.includes("opatur") || q.includes("edtech"))) ||
                    (nameL.includes("leadscraper") && (q.includes("lead") || q.includes("scraper"))) ||
                    (nameL.includes("extracast") && (q.includes("extracast") || q.includes("casting"))) ||
                    (nameL.includes("navoto") && (q.includes("prompt") || q.includes("navoprompt")));
            });

            if (matchedProject) {
                const codeText = matchedProject.links.code
                    ? `Source Code: ${matchedProject.links.code}`
                    : `To access source code, contact **Vicky Singh** at +91 8287149587.`;
                return `### ${matchedProject.name}\n${matchedProject.desc}\n\n- **Live URL:** ${matchedProject.links.view}\n- ${codeText}`;
            }

            if (/^(hi|hello|hey|namaste|hii)\b/.test(q)) {
                return "Hi there! I'm **Vicky's AI Assistant**. Ask me anything about **Vicky Singh** — his projects, skills, experience, education, resume, or contact details!";
            }

            if (q.includes("about") || q.includes("who") || q.includes("bio") || (q.includes("vicky") && !q.includes("contact"))) {
                return "### About Vicky Singh\n**Vicky Singh** is a **Full Stack Developer** in Delhi, India with 1+ year of experience building real-time, production-grade web applications.\n\n- **Core Stack:** React.js, Next.js, Node.js, Cloudflare Workers\n- **AI & Automation:** Cursor AI, Antigravity AI, RAG, CI/CD pipelines\n- **Focus:** Dashboards, security software, and scalable client-facing enterprise platforms";
            }

            if (q.includes("project") || q.includes("work") || q.includes("portfolio") || q.includes("built") || q.includes("made")) {
                const top6 = projects.slice(0, 6);
                if (top6.length) {
                    const list = top6.map(p => `- **${p.name}** — ${p.links.view}`).join("\n");
                    return `### Featured Projects\n${list}\n\nSee the previews below or click **View All** in the Projects section to view all ${projects.length} projects.`;
                }
                return "Check out Vicky's featured projects in the **Projects** section on this page!";
            }

            if (q.includes("skill") || q.includes("tech") || q.includes("stack") || q.includes("react") || q.includes("node") || q.includes("cloudflare") || q.includes("python") || q.includes("rag") || q.includes("ai")) {
                const names = skills.length
                    ? skills.map(s => s.name).join(", ")
                    : "ReactJS, NodeJS, Android, TailwindCSS, Bootstrap, HTML5, CSS3, JavaScript, PHP, Python, MySQL, PostgreSQL, AWS, Cloudflare, Netlify, GitHub, AI, RAG";
                return `### Skills & Technologies\n${names}`;
            }

            if (q.includes("experience") || q.includes("company") || q.includes("job") || q.includes("intern") || q.includes("navoto") || q.includes("ananta")) {
                return "### Work Experience\n- **Full Stack Developer** — Navoto Pvt. Ltd. (Aug 2025 – Present)\n- **Web Developer Intern** — Ananta Business Services (Sep 2024 – Mar 2025)\n- **Frontend Developer** — Self Employed (Feb 2023 – Aug 2024)\n- **Web Development & SEO Intern** — Bharat Intern (Mar 2024 – Apr 2024)\n- **Website Developer Intern** — The Spark Foundation (Dec 2023 – Jan 2024)\n- **Mobile App Developer Intern** — CodSoft (Apr 2021 – May 2021)";
            }

            if (q.includes("education") || q.includes("college") || q.includes("school") || q.includes("degree") || q.includes("bca")) {
                return "### Education\n- **Bachelor of Computer Application (BCA)** — Don Bosco Institute of Technology, IPU (2022–2025)\n- **HSC Commerce & Informatic Practices** — Govt. Boys Sr. Sec. School No.2, CBSE (2020–2022)";
            }

            if (q.includes("resume") || q.includes("cv")) {
                return "### Vicky's Resume\nYou can view Vicky's resume here: https://plum-merilyn-70.tiiny.site";
            }

            if (q.includes("contact") || q.includes("phone") || q.includes("number") || q.includes("call") || q.includes("email") || q.includes("mail") || q.includes("hire") || q.includes("code") || q.includes("reach")) {
                return "### Contact Vicky Singh\n- **Phone:** +91 8287149587\n- **Email:** vicky04804@gmail.com\n- **Location:** Delhi, India - 110044";
            }

            return REFUSAL_MSG;
        }

        async function streamGroqReply(userText, botBubble) {
            const { model, proxyUrl } = getProxyConfig();
            const messagesPayload = [
                { role: "system", content: buildSystemPrompt() },
                ...chatHistory.slice(-10),
                { role: "user", content: userText }
            ];

            const response = await fetch(proxyUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model,
                    messages: messagesPayload,
                    temperature: 0.5,
                    max_tokens: 450,
                    stream: true
                })
            });

            if (!response.ok || !response.body) {
                throw new Error(`Proxy error ${response.status}`);
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder("utf-8");
            let buffer = "";
            let fullText = "";

            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                buffer = lines.pop() || "";

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed.startsWith("data:")) continue;
                    const payload = trimmed.slice(5).trim();
                    if (payload === "[DONE]") continue;
                    try {
                        const json = JSON.parse(payload);
                        const delta = json.choices?.[0]?.delta?.content || "";
                        if (delta) {
                            fullText += delta;
                            botBubble.classList.remove("typing");
                            botBubble.innerHTML = formatBotMarkdown(fullText);
                            messagesEl.scrollTop = messagesEl.scrollHeight;
                        }
                    } catch (_) {}
                }
            }

            if (!fullText.trim()) {
                throw new Error("Empty LLM response");
            }
            chatHistory.push({ role: "user", content: userText }, { role: "assistant", content: fullText });
            attachVisualCards(botBubble, userText, fullText);
        }

        async function sendUserQuery(text) {
            const clean = text.trim().slice(0, 400);
            if (!clean || isBusy) return;
            isBusy = true;
            appendMessage(escapeHtml(clean), "user");

            const botBubble = appendMessage("Thinking...", "bot typing");
            await proxyCheckPromise;

            if (serverGroqReady) {
                try {
                    await streamGroqReply(clean, botBubble);
                    isBusy = false;
                    return;
                } catch (err) {
                    console.warn("Groq proxy fallback:", err);
                }
            }

            setTimeout(() => {
                const reply = buildLocalReply(clean);
                botBubble.classList.remove("typing");
                botBubble.innerHTML = formatBotMarkdown(reply);
                attachVisualCards(botBubble, clean, reply);
                isBusy = false;
            }, 240);
        }

        function setOpen(open) {
            wrapper.classList.toggle("open", open);
            chatWindow.classList.toggle("open", open);
            chatWindow.setAttribute("aria-hidden", open ? "false" : "true");
            if (open) {
                updateModeLabel();
                if (messagesEl.children.length === 0) {
                    appendMessage(formatBotMarkdown("Hi! I'm **Vicky's AI Assistant**. Ask me anything about **Vicky Singh** — his bio, projects, skills, experience, or contact details!"), "bot");
                }
                setTimeout(() => input.focus(), 50);
            }
        }

        updateModeLabel();
        const proxyCheckPromise = checkServerProxy();

        toggleBtn.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(!wrapper.classList.contains("open"));
        });

        if (closeBtn) {
            closeBtn.addEventListener("click", function (e) {
                e.preventDefault();
                setOpen(false);
            });
        }

        form.addEventListener("submit", (e) => {
            e.preventDefault();
            const val = input.value;
            input.value = "";
            sendUserQuery(val);
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initPortfolioChatbot);
    } else {
        initPortfolioChatbot();
    }
})();
