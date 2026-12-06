// Workbench behavior: the tab, Explorer entry and status bar follow the section in view,
// plus the theme toggle, the Explorer toggle, quick open (Ctrl K) and the minimap.
(function () {
    "use strict";

    var root = document.documentElement;
    var body = document.body;
    var editor = document.getElementById("editor");
    var files = Array.prototype.slice.call(editor.querySelectorAll(".file"));
    var tabStrip = document.querySelector(".tabs");
    var tabs = document.querySelectorAll(".tab[data-target]");
    var treeItems = document.querySelectorAll(".tree-item[data-target]");
    var breadcrumbs = document.querySelector(".breadcrumbs");
    var crumb = document.getElementById("crumb");
    var sbLang = document.getElementById("sb-lang");
    var sbPos = document.getElementById("sb-pos");
    var LINES = "h2, h3, p, li, dt";

    // Phones: an arrow at each end of the tab bar while more tabs are off screen that way; a tap scrolls
    // to them. The target is clamped to the ends, and taps in a row add up from the last target.
    var tabsMore = document.querySelector(".tabs-more");
    var tabsLess = document.querySelector(".tabs-less");
    var tabsTarget = null;
    function updateTabsMore() {
        var max = tabStrip.scrollWidth - tabStrip.clientWidth;
        tabsMore.hidden = tabStrip.scrollLeft >= max - 4;
        tabsLess.hidden = tabStrip.scrollLeft <= 4;
        if (tabsTarget !== null && Math.abs(tabStrip.scrollLeft - tabsTarget) < 2) tabsTarget = null;
    }
    function scrollTabs(dir) {
        var max = tabStrip.scrollWidth - tabStrip.clientWidth;
        var from = tabsTarget === null ? tabStrip.scrollLeft : tabsTarget;
        tabsTarget = Math.max(0, Math.min(max, from + dir * tabStrip.clientWidth * 0.6));
        tabStrip.scrollTo({ left: tabsTarget, behavior: "smooth" });
    }
    if (tabsMore && tabsLess) {
        tabsMore.addEventListener("click", function () { scrollTabs(1); });
        tabsLess.addEventListener("click", function () { scrollTabs(-1); });
        tabStrip.addEventListener("scroll", updateTabsMore, { passive: true });
        window.addEventListener("resize", updateTabsMore);
        updateTabsMore();
    }

    // The visitor's OS. On a Mac, shortcut labels use Mac keys. The remote indicator explains why the
    // terminal runs bash: WSL on Windows, SSH on a Mac; a Linux terminal is local, so Linux gets none.
    var platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.userAgent;
    var OS = /mac/i.test(platform) ? "mac" : /win/i.test(platform) ? "win" : "linux";
    window.keyLabel = function (s) {
        return OS !== "mac" ? s : s.replace(/Ctrl K/g, "⌘K").replace(/Ctrl\+/g, "⌃").replace(/Alt\+/g, "⌥");
    };
    if (OS === "mac") {
        Array.prototype.slice.call(document.querySelectorAll("kbd, [title*='Ctrl']")).forEach(function (el) {
            if (el.title) el.title = keyLabel(el.title);
            if (el.tagName === "KBD") el.textContent = keyLabel(el.textContent);
        });
    }
    var remote = OS === "win" ? "WSL: Ubuntu" : OS === "mac" ? "SSH: " + location.hostname : "";
    if (remote) {
        var sbRemote = document.createElement("span");
        sbRemote.className = "sb-item sb-remote desk-only";
        sbRemote.title = "Editing on " + remote;
        sbRemote.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 5.5 7.5 9.5 3.5 13.5M12.5 1.5 8.5 5.5 12.5 9.5" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        sbRemote.appendChild(document.createTextNode(remote));
        document.querySelector(".sb-left").insertBefore(sbRemote, document.querySelector(".sb-left").firstChild);
    }

    // Bottom edge of the sticky chrome; content above it is hidden.
    function chromeBottom() {
        var el = breadcrumbs && breadcrumbs.offsetHeight ? breadcrumbs : tabStrip;
        return el.getBoundingClientRect().bottom;
    }

    // Section tracking
    var currentId = null;

    function currentFile(top) {
        var atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        if (atEnd) return files[files.length - 1];
        var found = files[0];
        for (var i = 0; i < files.length; i++) {
            if (files[i].getBoundingClientRect().top <= top + 8) found = files[i];
        }
        return found;
    }

    function revealTab(tab) {
        var left = tab.offsetLeft, right = left + tab.offsetWidth;
        if (left < tabStrip.scrollLeft) tabStrip.scrollLeft = left - 24;
        else if (right > tabStrip.scrollLeft + tabStrip.clientWidth) tabStrip.scrollLeft = right - tabStrip.clientWidth + 24;
    }

    function updateSection() {
        var top = chromeBottom();
        var file = currentFile(top);
        if (!file) return;

        if (file.id !== currentId) {
            currentId = file.id;
            tabs.forEach(function (t) {
                var on = t.getAttribute("data-target") === currentId;
                t.classList.toggle("active", on);
                if (on) { t.setAttribute("aria-current", "true"); revealTab(t); }
                else t.removeAttribute("aria-current");
            });
            treeItems.forEach(function (t) {
                t.classList.toggle("active", t.getAttribute("data-target") === currentId);
            });
            if (crumb) crumb.textContent = file.getAttribute("data-name");
            if (sbLang) sbLang.textContent = file.getAttribute("data-lang");
        }

        if (sbPos) {
            var lines = file.querySelectorAll(LINES), n = 1;
            for (var i = 0; i < lines.length; i++) {
                if (lines[i].getBoundingClientRect().bottom > top) { n = i + 1; break; }
            }
            sbPos.textContent = "Ln " + n + ", Col 1";
        }
    }

    // Theme toggle: the system theme applies until the visitor picks one.
    var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
    var themeButton = document.getElementById("theme-toggle");

    function effectiveTheme() {
        return root.getAttribute("data-theme") || (darkQuery.matches ? "dark" : "light");
    }

    function labelThemeButton() {
        var next = effectiveTheme() === "dark" ? "light" : "dark";
        themeButton.setAttribute("aria-label", "Switch to " + next + " theme");
        themeButton.title = "Switch to " + next + " theme";
    }

    if (themeButton) {
        labelThemeButton();
        themeButton.addEventListener("click", function () {
            var next = effectiveTheme() === "dark" ? "light" : "dark";
            root.setAttribute("data-theme", next);
            try { localStorage.setItem("theme", next); } catch (e) {}
            labelThemeButton();
        });
        darkQuery.addEventListener("change", labelThemeButton);
    }

    // Explorer toggle
    var explorerButton = document.getElementById("explorer-toggle");
    if (explorerButton) {
        explorerButton.addEventListener("click", function () {
            var hidden = body.classList.toggle("sidebar-hidden");
            explorerButton.classList.toggle("active", !hidden);
            explorerButton.setAttribute("aria-pressed", String(!hidden));
            renderMinimap();
            updateSection();
        });
    }

    // Quick open
    var qo = document.getElementById("quickopen");
    var qoInput = qo.querySelector("input");
    var qoItems = Array.prototype.slice.call(qo.querySelectorAll(".qo-list li"));
    var qoReturnFocus = null;

    function visibleItems() {
        return qoItems.filter(function (li) { return !li.hidden; });
    }

    function select(li) {
        qoItems.forEach(function (x) { x.classList.toggle("sel", x === li); });
    }

    function filterItems() {
        var q = qoInput.value.trim().toLowerCase();
        qoItems.forEach(function (li) { li.hidden = q !== "" && li.textContent.toLowerCase().indexOf(q) === -1; });
        select(visibleItems()[0] || null);
    }

    function openQuickOpen() {
        qoReturnFocus = document.activeElement;
        qo.hidden = false;
        qoInput.value = "";
        filterItems();
        qoInput.focus();
    }

    function closeQuickOpen() {
        qo.hidden = true;
        if (qoReturnFocus && qoReturnFocus.focus) qoReturnFocus.focus();
    }

    document.querySelectorAll("[data-quickopen]").forEach(function (b) {
        b.addEventListener("click", openQuickOpen);
    });

    qo.addEventListener("mousedown", function (e) {
        if (e.target === qo) closeQuickOpen();
    });
    qo.addEventListener("click", function (e) {
        if (e.target.closest("a")) qo.hidden = true;
    });
    qoInput.addEventListener("input", filterItems);
    qoInput.addEventListener("keydown", function (e) {
        var items = visibleItems();
        var i = items.indexOf(qo.querySelector("li.sel"));
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!items.length) return;
            i = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
            select(items[i]);
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (i >= 0) { qo.hidden = true; items[i].querySelector("a").click(); }
        } else if (e.key === "Escape") {
            closeQuickOpen();
        }
    });
    document.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
            e.preventDefault();
            if (qo.hidden) openQuickOpen(); else closeQuickOpen();
        } else if (e.key === "Escape" && !qo.hidden) {
            closeQuickOpen();
        }
    });

    // Figures open full size over the page, in the same tab. Esc, the X or a click outside the image
    // closes them. Ctrl-, Shift- or middle-click still opens the image in a new tab.
    var lightbox = document.getElementById("lightbox");
    var lbImg = lightbox.querySelector("img");
    editor.addEventListener("click", function (e) {
        var a = e.target.closest(".media a");
        if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        lbImg.src = a.href;
        lbImg.alt = a.querySelector("img").alt;
        lightbox.showModal();
    });
    lightbox.addEventListener("click", function (e) {
        if (e.target !== lbImg) lightbox.close();
    });

    // Minimap: a scaled copy of the editor. Click or drag it to scroll.
    var minimap = document.querySelector(".minimap");
    var mmContent = minimap.querySelector(".mm-content");
    var mmSlider = minimap.querySelector(".mm-slider");
    var mmScale = 0, mmOffset = 0;

    function minimapShown() {
        return minimap.offsetWidth > 0;
    }

    function renderMinimap() {
        if (!minimapShown()) return;
        var copy = editor.cloneNode(true);
        copy.removeAttribute("id");
        copy.querySelectorAll("[id]").forEach(function (el) { el.removeAttribute("id"); });
        mmContent.replaceChildren(copy);
        mmContent.style.width = editor.offsetWidth + "px";
        // Scale to the text column, not the whole editor, whose right side is empty on a wide window.
        var col = Array.prototype.filter.call(editor.querySelectorAll(".file > :not(.file-head)"), function (el) {
            return el.offsetWidth > 0;
        })[0];
        var used = col ? col.getBoundingClientRect().right - editor.getBoundingClientRect().left + 32 : editor.offsetWidth;
        mmScale = minimap.clientWidth / Math.min(editor.offsetWidth, used);
        mmContent.style.transform = "scale(" + mmScale + ")";
        updateMinimap();
    }

    // Between the sticky chrome and the status bar, or the terminal when it's open.
    function visibleHeight() {
        var term = parseFloat(getComputedStyle(root).getPropertyValue("--term-h")) || 0;
        return window.innerHeight - chromeBottom() - document.querySelector(".statusbar").offsetHeight - term;
    }

    function editorTop() {
        return editor.getBoundingClientRect().top + window.scrollY;
    }

    function updateMinimap() {
        if (!mmScale || !minimapShown()) return;
        var contentH = editor.offsetHeight * mmScale;
        var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        var frac = maxScroll > 0 ? window.scrollY / maxScroll : 0;
        mmOffset = Math.max(0, contentH - minimap.clientHeight) * frac;
        mmContent.style.top = -mmOffset + "px";
        var visTop = window.scrollY + chromeBottom() - editorTop();
        mmSlider.style.top = (visTop * mmScale - mmOffset) + "px";
        mmSlider.style.height = visibleHeight() * mmScale + "px";
    }

    function scrollFromMinimap(clientY) {
        var y = clientY - minimap.getBoundingClientRect().top + mmOffset;
        var target = editorTop() + y / mmScale - chromeBottom() - visibleHeight() / 2;
        window.scrollTo({ top: Math.max(0, target), behavior: "instant" });
    }

    var dragging = false;
    minimap.addEventListener("pointerdown", function (e) {
        dragging = true;
        minimap.setPointerCapture(e.pointerId);
        scrollFromMinimap(e.clientY);
    });
    minimap.addEventListener("pointermove", function (e) {
        if (dragging) scrollFromMinimap(e.clientY);
    });
    minimap.addEventListener("pointerup", function () { dragging = false; });
    minimap.addEventListener("pointercancel", function () { dragging = false; });

    // Wiring
    var ticking = false;
    function onScroll() {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(function () {
            ticking = false;
            updateSection();
            updateMinimap();
        });
    }

    var resizeTimer = null;
    function onResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () { renderMinimap(); updateSection(); }, 150);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("load", renderMinimap);
    // A fold that opens or closes changes the page's height: redraw once its animation is done.
    editor.addEventListener("toggle", function () { setTimeout(renderMinimap, 260); }, true);
    // ChatHallulu's side bar and the terminal change the editor's size as they open, close or are dragged.
    document.addEventListener("chatresize", onResize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(renderMinimap);

    // The name types itself once, then an editor caret blinks a few times (CSS) and goes.
    // Screen readers get the full name from aria-label.
    document.querySelectorAll(".profile h1").forEach(function (h) {
        var name = h.textContent.trim();
        var typed = document.createElement("span");
        var caret = document.createElement("span");
        caret.className = "caret";
        caret.setAttribute("aria-hidden", "true");
        typed.setAttribute("aria-hidden", "true");
        h.setAttribute("aria-label", name);
        h.style.minHeight = h.offsetHeight + "px";  // keep the layout still while it types
        h.replaceChildren(typed, caret);
        var i = 0;
        (function step() {
            typed.textContent = name.slice(0, ++i);
            if (i < name.length) setTimeout(step, 45);
            else h.style.minHeight = "";
        })();
    });

    updateSection();
    renderMinimap();
})();
