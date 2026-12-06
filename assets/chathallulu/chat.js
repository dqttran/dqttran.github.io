// ChatHallulu's side bar: opening and sizing it, its input, and drawing the answers, after the Claude Code
// extension. The answers come from a Cloudflare Worker (tools/chathallulu/api/), whose address is
// chathallulu_api in _config.yml.
(function () {
    "use strict";

    var root = document.documentElement;
    var body = document.body;
    var panel = document.getElementById("chat-panel");
    if (!panel) return;
    var term = document.getElementById("chat-term");
    var log = document.getElementById("chat-log");
    var form = document.getElementById("chat-form");
    var input = document.getElementById("chat-input");
    var spinner = document.getElementById("chat-spinner");
    var suggest = document.getElementById("chat-suggest");
    var hint = document.getElementById("chat-hint");
    var status = document.getElementById("chat-status");
    var statusLine = document.getElementById("chat-status-line");
    var sendButton = document.getElementById("chat-send");
    var explorerButton = document.getElementById("explorer-toggle");
    var toggles = document.querySelectorAll("[data-chat-toggle]");
    var welcome = log.querySelector(".t-welcome").cloneNode(true);
    var EMAIL = panel.getAttribute("data-email");
    var NAME = panel.getAttribute("data-name");
    var phone = window.matchMedia("(max-width: 767.98px)");
    var keys = window.keyLabel || function (s) { return s; };  // Mac key names, from vscode.js

    // ---- Side bar: open, close, resize ----
    // It takes about 30% of the window, or the width the visitor dragged it to, but leaves the editor
    // at least EDITOR_MIN. On a window too narrow for both it covers the editor instead.
    var MIN_W = 300, MAX_W = 720, EDITOR_MIN = 520;
    var width = 0, returnFocus = null, hidExplorer = false, togglingExplorer = false;
    try { width = +localStorage.getItem("chat-w") || 0; } catch (e) {}

    function px(name, from) {
        return parseFloat(getComputedStyle(from || root).getPropertyValue(name)) || 0;
    }

    function wanted() {
        return width || Math.min(480, Math.max(320, Math.round(window.innerWidth * 0.3)));
    }

    // Room left for the editor beside a side bar this wide.
    function editorRoom(w) {
        var explorer = body.classList.contains("sidebar-hidden") ? 0 : px("--sb-w");
        return window.innerWidth - px("--ab-w") - explorer - px("--mm-w", body) - w;
    }

    function layout() {
        var open = !panel.hidden && !phone.matches, w = 0, overlay = false;
        if (open) {
            w = Math.max(MIN_W, Math.min(wanted(), MAX_W, editorRoom(0) - EDITOR_MIN));
            overlay = editorRoom(w) < EDITOR_MIN;
            if (overlay) w = Math.min(wanted(), window.innerWidth - px("--ab-w"));
            panel.style.width = w + "px";
        } else {
            panel.style.width = "";
        }
        body.classList.toggle("chat-overlay", open && overlay);
        root.style.setProperty("--chat-w", (open && !overlay ? w : 0) + "px");
        document.dispatchEvent(new Event("chatresize"));
    }

    function toggleExplorer() {
        togglingExplorer = true;
        explorerButton.click();
        togglingExplorer = false;
    }

    function openPanel() {
        returnFocus = document.activeElement;
        body.querySelectorAll(".tb-chat.invite").forEach(function (b) { b.classList.remove("invite"); });
        try { sessionStorage.setItem("chat-seen", "1"); } catch (e) {}
        panel.hidden = false;
        body.classList.add("chat-open");
        toggles.forEach(function (t) { t.setAttribute("aria-expanded", "true"); });
        // Where the editor would get too narrow, the Explorer makes room, as VS Code lets you do by hand.
        // It comes back when the chat closes.
        if (!phone.matches && explorerButton && !body.classList.contains("sidebar-hidden") &&
            editorRoom(Math.max(MIN_W, Math.min(wanted(), MAX_W))) < EDITOR_MIN) {
            toggleExplorer();
            hidExplorer = true;
        }
        layout();
        fitPhone();
        input.focus();
        stickToBottom();
    }

    function closePanel() {
        panel.hidden = true;
        body.classList.remove("chat-open");
        toggles.forEach(function (t) { t.setAttribute("aria-expanded", "false"); });
        if (hidExplorer && body.classList.contains("sidebar-hidden")) toggleExplorer();
        hidExplorer = false;
        layout();
        fitPhone();
        if (returnFocus && returnFocus.focus && !panel.contains(returnFocus)) returnFocus.focus();
    }

    function togglePanel() {
        if (panel.hidden) openPanel(); else closePanel();
    }

    toggles.forEach(function (t) { t.addEventListener("click", togglePanel); });

    // Until the chat is opened in this tab, the title bar button ripples a few times on each page load to
    // say it's there. With reduced motion it glows in place instead.
    var seen = false;
    try { seen = !!sessionStorage.getItem("chat-seen"); } catch (e) {}
    if (!seen) body.querySelectorAll(".tb-chat").forEach(function (b) { b.classList.add("invite"); });
    document.getElementById("chat-close").addEventListener("click", closePanel);
    document.addEventListener("keydown", function (e) {
        if (e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && e.code === "KeyI") {
            e.preventDefault();
            togglePanel();
        }
    });
    // Showing or hiding the Explorer by hand changes the room, and it's then the visitor's choice.
    if (explorerButton) explorerButton.addEventListener("click", function () {
        if (!togglingExplorer) hidExplorer = false;
        if (!panel.hidden) layout();
    });

    // Drag the left edge to resize, as in VS Code. A double-click goes back to the default width.
    var sash = panel.querySelector(".chat-sash");
    var dragging = false;
    sash.addEventListener("pointerdown", function (e) {
        dragging = true;
        sash.setPointerCapture(e.pointerId);
        body.classList.add("chat-dragging");
    });
    sash.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        width = Math.max(MIN_W, window.innerWidth - e.clientX);
        layout();
    });
    function endDrag() {
        if (!dragging) return;
        dragging = false;
        body.classList.remove("chat-dragging");
        width = parseFloat(panel.style.width) || width;
        try { localStorage.setItem("chat-w", String(Math.round(width))); } catch (e) {}
    }
    sash.addEventListener("pointerup", endDrag);
    sash.addEventListener("pointercancel", endDrag);
    sash.addEventListener("dblclick", function () {
        width = 0;
        try { localStorage.removeItem("chat-w"); } catch (e) {}
        layout();
    });

    window.addEventListener("resize", layout);
    phone.addEventListener("change", layout);

    // Phones: iOS Safari doesn't shrink the page for the keyboard, it slides the page up under it. The
    // panel would then go up with the page, leave its empty space at the top, and let the page show below.
    // So it follows the visible area instead: with the keyboard up it fills exactly the part above it.
    var vv = window.visualViewport;
    function fitPhone() {
        if (!vv || panel.hidden || !phone.matches) {
            panel.style.removeProperty("--chat-top");
            panel.style.removeProperty("--chat-h");
            return;
        }
        var keyboard = window.innerHeight - vv.height > 80;
        var top = keyboard ? 0 : px("--title-h");
        panel.style.setProperty("--chat-top", (vv.offsetTop + top) + "px");
        panel.style.setProperty("--chat-h", (vv.height - top) + "px");
        if (stuck) term.scrollTop = term.scrollHeight;
    }
    if (vv) {
        vv.addEventListener("resize", fitPhone);
        vv.addEventListener("scroll", fitPhone);
    }
    // A drag that the conversation can't scroll would scroll the page behind it instead.
    panel.addEventListener("touchmove", function (e) {
        if (!phone.matches) return;
        var t = e.target.closest(".term, .t-suggest, textarea");
        if (!t || t.scrollHeight <= t.clientHeight) e.preventDefault();
    }, { passive: false });

    // ---- Writing to the chat ----
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    // Plain text, with the email address as a link. Model output only ever goes in as text.
    function withEmail(node, text) {
        node.textContent = "";
        var parts = EMAIL ? text.split(EMAIL) : [text];
        parts.forEach(function (p, i) {
            if (i) {
                var a = el("a", null, EMAIL);
                a.href = "mailto:" + EMAIL;
                node.appendChild(a);
            }
            node.appendChild(document.createTextNode(p));
        });
        return node;
    }

    // Follow new output, unless the visitor has scrolled up to read.
    var stuck = true;
    term.addEventListener("scroll", function () {
        stuck = term.scrollHeight - term.scrollTop - term.clientHeight < 40;
        panel.classList.toggle("scrolled", term.scrollTop > 0);
    });
    function stickToBottom() {
        if (stuck) term.scrollTop = term.scrollHeight;
    }

    // Each question starts a turn: the question in a box, then the steps that answer it.
    var turn = null;
    function host() { return turn || log; }

    // A step led by a dot: green for a search, plain for an answer, magenta for a made-up one, red for an error.
    function dotRow(kind) {
        var row = el("div", "t-step t-" + kind);
        var b = el("div", "t-body");
        row.appendChild(b);
        host().appendChild(row);
        stickToBottom();
        return b;
    }

    // A line under the step above it.
    function subRow(cls) {
        var row = el("div", "t-sub" + (cls ? " " + cls : ""));
        var b = el("div", "t-body");
        row.appendChild(b);
        host().appendChild(row);
        stickToBottom();
        return b;
    }

    function echo(text) {
        turn = el("div", "t-turn");
        turn.appendChild(el("div", "t-user", text));
        log.appendChild(turn);
        stuck = true;
        stickToBottom();
    }

    function note(text, cls) {
        withEmail(subRow(cls || "t-dim"), text);
    }

    // Labeled answers to general questions count as warnings in the status bar, next to the 0 errors,
    // and the terminal panel lists them under Problems.
    var warnings = 0;
    var sbWarn = document.getElementById("sb-warn");
    var sbProblems = document.getElementById("sb-problems");
    function countWarning(q, tag) {
        document.dispatchEvent(new CustomEvent("chatwarning", { detail: { q: q, tag: tag } }));
        if (!sbWarn) return;
        warnings++;
        sbWarn.textContent = warnings;
        sbProblems.title = warnings + (warnings === 1 ? " answer" : " answers") + " by ChatHallulu not from " + NAME + "'s site";
    }

    // ---- Spinner ----
    var spinVerb = spinner.querySelector(".t-verb");
    var spinTime = spinner.querySelector(".t-dim");
    var spinTimer = null, spinStart = 0, spinStoppable = false;

    function tick() {
        var s = Math.floor((Date.now() - spinStart) / 1000) + "s";
        spinTime.textContent = "(" + (spinStoppable ? s + ", esc to interrupt" : s) + ")";
    }

    function spin(verb, stoppable) {
        spinVerb.textContent = verb + "…";
        spinStoppable = !!stoppable;
        if (!spinTimer) {
            spinner.hidden = false;
            spinStart = Date.now();
            spinTimer = setInterval(tick, 250);
        }
        tick();
        stickToBottom();
    }

    function stopSpin() {
        clearInterval(spinTimer);
        spinTimer = null;
        spinner.hidden = true;
    }

    // ---- Asking ----
    // The model runs on a Cloudflare Worker (tools/chathallulu/api/). It reads the whole site with each
    // question and streams the answer back as lines of JSON: {text}, then {sources, general}, or {error}.
    var API = panel.getAttribute("data-api");
    var TAG = "General knowledge, not from " + NAME + "'s site.";
    var HISTORY = 6;             // earlier messages sent along, so follow-up questions work
    var state = "ready";
    var history = [];            // [{role, content}] of this chat
    var current = null;

    // The send button turns into a stop button while an answer is being written.
    function setState(s) {
        state = s;
        panel.setAttribute("data-state", s);
        var busy = s === "busy";
        sendButton.classList.toggle("t-stop", busy);
        sendButton.querySelector("i").className = "fa-solid fa-" + (busy ? "stop" : "arrow-up");
        sendButton.setAttribute("aria-label", busy ? "Interrupt" : "Send");
        sendButton.title = busy ? "Interrupt (Esc)" : "Send (Enter)";
    }
    setState(API ? "ready" : "off");
    status.textContent = API ? "online" : "not set up";

    // An error the Worker wrote for visitors, as opposed to one from the browser.
    function WorkerError(message) { this.message = message; }

    // The answer as shown: without the model's [general] tag, or a tag still arriving, and without
    // markdown the chat shows as plain text (models add **bold** and "*   " bullets despite being asked not to).
    function shown(text) {
        return text.replace(/\s*\[general\]/gi, "").replace(/\s*\[(g|ge|gen|gene|gener|genera|general)?$/i, "")
            .replace(/\*\*|__/g, "").replace(/^[ \t]*[*•][ \t]+/gm, "- ").replace(/^#{1,6}[ \t]+/gm, "").trim();
    }

    function showSources(list) {
        var call = dotRow("tool");
        call.parentNode.classList.add("t-search");
        call.appendChild(el("strong", null, "Sources"));
        call.appendChild(document.createTextNode(" "));
        call.appendChild(el("span", "t-arg", list.length === 1 ? "1 passage from this site" : list.length + " passages from this site"));
        var box = subRow("t-search");
        list.forEach(function (p) {
            var card = el("details", "t-src");
            var head = el("summary");
            head.appendChild(el("span", "t-dim", "[" + p.n + "] "));
            head.appendChild(el("span", "t-file", p.file));
            head.appendChild(el("span", "t-dim", " › "));
            head.appendChild(document.createTextNode(p.title));
            card.appendChild(head);
            card.appendChild(el("div", "t-passage", p.text));
            if (p.anchor) {
                var a = el("a", "t-goto", "Go to this section");
                a.href = "#" + p.anchor;
                card.appendChild(a);
            }
            box.appendChild(card);
        });
    }

    function ask(q) {
        if (!API) {
            withEmail(dotRow("err"), "I'm not switched on yet. Email " + NAME + " at " + EMAIL + " instead.");
            return;
        }
        setState("busy");
        var c = current = { text: "", row: null, ctrl: new AbortController(), stopped: false };
        var end = null;
        log.setAttribute("aria-busy", "true");
        spin("Thinking", true);

        function draw() {
            if (!c.row) { c.row = dotRow("say"); spin("Writing", true); }
            withEmail(c.row, shown(c.text));
            stickToBottom();
        }
        function line(s) {
            if (!s.trim()) return;
            var m = JSON.parse(s);
            if (m.error) throw new WorkerError(m.error);
            if (m.text) { c.text += m.text; draw(); }
            if (m.sources) end = m;
        }

        fetch(API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ q: q, history: history.slice(-HISTORY) }),
            signal: c.ctrl.signal
        }).then(function (r) {
            var reader = r.body.getReader(), dec = new TextDecoder(), buf = "";
            function pump() {
                return reader.read().then(function (x) {
                    if (x.done) { line(buf); return; }
                    buf += dec.decode(x.value, { stream: true });
                    var parts = buf.split("\n");
                    buf = parts.pop();
                    parts.forEach(line);
                    return pump();
                });
            }
            return pump();
        }).then(function () {
            var answer = shown(c.text);
            if (!end) throw new WorkerError("The answer was cut off. Try again.");
            if (!answer) throw new WorkerError("I came up empty. Try asking another way.");
            if (end.sources.length) showSources(end.sources);
            if (end.general) {
                c.row.parentNode.className = "t-step t-play";
                note(TAG, "t-halluc");
                countWarning(q, TAG);
            }
            history.push({ role: "user", content: q }, { role: "assistant", content: answer });
        }).catch(function (e) {
            if (c.stopped) {
                if (c.row) c.row.parentNode.classList.add("t-stale");
                note("Interrupted.", "t-err");
            } else {
                withEmail(dotRow("err"), e instanceof WorkerError ? e.message
                    : "I couldn't reach my server. Check your connection and try again, or email " + NAME + " at " + EMAIL + ".");
            }
        }).then(function () {
            stopSpin();
            log.removeAttribute("aria-busy");
            current = null;
            setState("ready");
        });
    }

    function interrupt() {
        if (state !== "busy" || !current) return;
        current.stopped = true;
        current.ctrl.abort();
    }

    // ---- Commands ----
    var COMMANDS = [
        ["/help", "commands and shortcuts"],
        ["/about", "how I work"],
        ["/usage", "answers left and model"],
        ["/clear", "start a new chat"]
    ];

    function table(rows) {
        var t = el("div", "t-table");
        rows.forEach(function (r) {
            t.appendChild(el("span", "t-key", r[0]));
            t.appendChild(el("span", "t-dim", r[1]));
        });
        return t;
    }

    function help() {
        var b = subRow();
        b.appendChild(el("p", null, "Ask about " + NAME + " and I answer from this site, with the passages I used. I'll chat about anything else too, but my answers to general questions (capitals, science, the news) aren't from this site, so they get a label."));
        b.appendChild(el("p", null, "I remember this chat, so follow-up questions work. /clear starts over."));
        b.appendChild(table(COMMANDS));
        b.appendChild(table([
            ["Enter", "send"], ["Shift+Enter", "new line"], ["↑ ↓", "earlier questions"],
            ["Esc", "interrupt an answer"], [keys("Ctrl+Alt+I"), "open or close ChatHallulu"],
            [keys("Ctrl+`"), "the terminal: search, resume, contact, BibTeX"]
        ]));
    }

    var corpus = null;
    function about() {
        var b = subRow();
        corpus = corpus || fetch(panel.getAttribute("data-corpus")).then(function (r) { return r.json(); });
        corpus.then(function (c) {
            var notes = c.passages.filter(function (p) { return p.section === "ChatHallulu"; })[0];
            withEmail(b, notes.text);
            stickToBottom();
        }, function () {
            b.parentNode.classList.add("t-err");
            b.textContent = "I couldn't fetch my own notes. Try again in a moment.";
        });
    }

    // Today's share of the free plan, laid out like an account usage panel: a bar, the reset time, and
    // what it means in questions. The Worker adds up what Cloudflare says each answer cost.
    function usage() {
        var b = subRow("t-usage");
        if (!API) { b.textContent = "I'm not switched on yet, so nothing is used."; return; }
        b.textContent = "Checking…";
        fetch(API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usage: true })
        }).then(function (r) { return r.json(); }).then(function (j) {
            if (j.error) throw new WorkerError(j.error);
            var u = j.usage, pct = Math.min(100, Math.round(u.used / u.limit * 100));
            var reset = new Date(u.resets), mins = Math.max(0, Math.round((reset - Date.now()) / 60000));
            var until = mins >= 60 ? Math.floor(mins / 60) + " h " + (mins % 60) + " min" : mins + " min";
            var at = reset.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            b.textContent = "";
            b.appendChild(el("div", "t-usage-title", "Today's free answers"));
            var head = el("div", "t-usage-head");
            head.appendChild(el("span", null, "Used"));
            head.appendChild(el("span", null, pct === 0 && u.used > 0 ? "<1%" : pct + "%"));
            b.appendChild(head);
            var bar = el("div", "t-usage-bar" + (pct >= 100 ? " t-usage-full" : ""));
            var fill = el("span");
            fill.style.width = (u.used > 0 ? Math.max(pct, 1) : 0) + "%";
            bar.appendChild(fill);
            bar.setAttribute("role", "progressbar");
            bar.setAttribute("aria-valuenow", pct);
            bar.setAttribute("aria-valuemin", 0);
            bar.setAttribute("aria-valuemax", 100);
            bar.setAttribute("aria-label", "Today's free answers used");
            b.appendChild(bar);
            b.appendChild(el("div", "t-dim", "Resets at " + at + " (in " + until + ")"));
            b.appendChild(table([
                ["Left today", pct >= 100 ? "none, back after the reset" : "about " + u.left + " questions"],
                ["Answered today", String(u.questions)],
                ["Neurons", u.used.toLocaleString() + " of " + u.limit.toLocaleString()],
                ["Model", u.model + (u.backup ? " (a stand-in: Cloudflare retired the usual one)" : "")]
            ]));
            b.appendChild(el("p", "t-dim", "Shared by everyone on this site. The model runs on Cloudflare's free plan, which allows " + u.limit.toLocaleString() + " neurons (its unit of work) a day; a question costs about 30."));
            stickToBottom();
        }).catch(function (e) {
            b.parentNode.classList.add("t-err");
            b.textContent = e instanceof WorkerError ? e.message : "I couldn't reach my server. Try again in a moment.";
        });
    }

    // Back to the welcome, with a fresh memory.
    function newChat() {
        if (state === "busy") { flashHint("Still answering. Press Esc to interrupt."); return; }
        turn = null;
        history = [];
        log.replaceChildren(welcome.cloneNode(true));
        stuck = true;
        input.focus();
    }

    function command(line) {
        var name = line.split(/\s+/)[0].toLowerCase();
        if (name === "/clear") return newChat();
        echo(line);
        if (name === "/help") help();
        else if (name === "/about") about();
        else if (name === "/usage") usage();
        else note("There's no " + name + ". Try /help.", "t-err");
        stickToBottom();
    }

    // ---- Input ----
    var asked = [], askedPos = 0;
    var hintTimer = null;

    // A short message in place of the status, for a few seconds.
    function flashHint(text) {
        hint.textContent = text;
        hint.hidden = false;
        statusLine.hidden = true;
        clearTimeout(hintTimer);
        hintTimer = setTimeout(function () {
            hint.hidden = true;
            statusLine.hidden = false;
        }, 3000);
    }

    function submit(text) {
        var q = text.trim();
        if (!q) return true;
        if (state === "busy") { flashHint("Still answering. Press Esc to interrupt."); return false; }
        if (q.charAt(0) === "/") { command(q); return true; }
        asked.push(q);
        askedPos = asked.length;
        echo(q);
        ask(q);
        return true;
    }

    function resize() {
        input.style.height = "auto";
        input.style.height = input.scrollHeight + "px";
    }

    function setInput(value) {
        input.value = value;
        resize();
        input.setSelectionRange(value.length, value.length);
    }

    // Typing "/" lists the matching commands. Tab completes, Enter runs the selected one.
    var matches = [], selected = 0;
    function updateSuggest() {
        var v = input.value;
        matches = /^\/\S*$/.test(v) ? COMMANDS.filter(function (c) { return c[0].indexOf(v.toLowerCase()) === 0; }) : [];
        selected = 0;
        drawSuggest();
    }
    function drawSuggest() {
        suggest.hidden = !matches.length;
        suggest.replaceChildren.apply(suggest, matches.map(function (c, i) {
            var li = el("li", i === selected ? "sel" : null);
            li.appendChild(el("span", "t-key", c[0]));
            li.appendChild(el("span", "t-dim", c[1]));
            li.addEventListener("mousedown", function (e) {
                e.preventDefault();
                setInput(c[0]);
                send();
            });
            return li;
        }));
    }

    function send() {
        if (submit(input.value)) setInput("");
        updateSuggest();
    }

    input.addEventListener("input", function () { resize(); updateSuggest(); });
    input.addEventListener("keydown", function (e) {
        if (e.isComposing) return;
        if (matches.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            selected = (selected + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
            drawSuggest();
        } else if (matches.length && e.key === "Tab") {
            e.preventDefault();
            setInput(matches[selected][0]);
            updateSuggest();
        } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (matches.length) setInput(matches[selected][0]);
            send();
        } else if (e.key === "ArrowUp" && asked.length && input.value.lastIndexOf("\n", input.selectionStart - 1) === -1) {
            e.preventDefault();
            askedPos = Math.max(0, askedPos - 1);
            setInput(asked[askedPos]);
        } else if (e.key === "ArrowDown" && askedPos < asked.length && input.value.indexOf("\n", input.selectionEnd) === -1) {
            e.preventDefault();
            askedPos++;
            setInput(asked[askedPos] || "");
        } else if (e.key === "Escape" && matches.length) {
            matches = [];
            drawSuggest();
        }
    });
    // The send button doubles as the stop button.
    form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (state === "busy") interrupt(); else send();
    });
    document.getElementById("chat-slash").addEventListener("click", function () {
        setInput("/");
        updateSuggest();
        input.focus();
    });

    // Esc anywhere in the side bar interrupts an answer.
    panel.addEventListener("keydown", function (e) {
        if (e.key === "Escape") interrupt();
    });

    term.addEventListener("click", function (e) {
        // The welcome's example questions ask themselves.
        var example = e.target.closest(".t-try button");
        if (example) { submit(example.textContent); input.focus(); return; }
        // Clicking empty space puts the cursor in the input, as a terminal would.
        if (e.target === term || e.target === log) input.focus();
        // On phones the chat covers the page, so following a source link closes it.
        if (e.target.closest(".t-goto") && phone.matches) closePanel();
    });
})();
