(function () {
    var root = document.documentElement;

    /* Theme toggle: an explicit choice is remembered; otherwise follow the system. */
    var toggle = document.querySelector(".theme-toggle");
    var media = window.matchMedia("(prefers-color-scheme: dark)");

    function stored() {
        try { return localStorage.getItem("theme"); } catch (e) { return null; }
    }

    function apply(theme) {
        root.dataset.theme = theme;
        if (toggle) {
            var next = theme === "dark" ? "light" : "dark";
            toggle.setAttribute("aria-label", "Switch to " + next + " theme");
            toggle.setAttribute("title", "Switch to " + next + " theme");
        }
    }

    apply(root.dataset.theme || (media.matches ? "dark" : "light"));

    if (toggle) {
        toggle.addEventListener("click", function () {
            var theme = root.dataset.theme === "dark" ? "light" : "dark";
            apply(theme);
            try { localStorage.setItem("theme", theme); } catch (e) {}
        });
    }

    media.addEventListener("change", function (e) {
        if (!stored()) apply(e.matches ? "dark" : "light");
    });

    /* Mobile menu */
    var nav = document.querySelector(".site-nav");
    var menuBtn = document.querySelector(".menu-toggle");
    if (nav && menuBtn) {
        function setOpen(open) {
            nav.classList.toggle("open", open);
            menuBtn.setAttribute("aria-expanded", String(open));
        }
        menuBtn.addEventListener("click", function () {
            setOpen(!nav.classList.contains("open"));
        });
        nav.querySelectorAll(".nav-links a").forEach(function (a) {
            a.addEventListener("click", function () { setOpen(false); });
        });
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape") setOpen(false);
        });
    }

    /* Scroll-spy: mark the nav link for the section in view. */
    var spyLinks = Array.prototype.filter.call(
        document.querySelectorAll(".nav-links a"),
        function (a) { return a.hash && document.getElementById(a.hash.slice(1)); }
    );
    if (spyLinks.length && "IntersectionObserver" in window) {
        var visible = new Map();
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                visible.set(entry.target.id, entry.isIntersecting);
            });
            var current = null;
            spyLinks.some(function (a) {
                if (visible.get(a.hash.slice(1))) { current = a; return true; }
                return false;
            });
            spyLinks.forEach(function (a) {
                if (a === current) a.setAttribute("aria-current", "location");
                else a.removeAttribute("aria-current");
            });
        }, { rootMargin: "-80px 0px -55% 0px" });
        spyLinks.forEach(function (a) {
            observer.observe(document.getElementById(a.hash.slice(1)));
        });
    }

    /* Publication filters */
    var chips = document.querySelectorAll(".pub-toolbar .chip");
    var pubs = document.querySelectorAll(".pub");
    var groups = document.querySelectorAll(".pub-year-group");
    var count = document.querySelector(".pub-count");
    if (chips.length && pubs.length) {
        function filter(key) {
            var shown = 0;
            pubs.forEach(function (pub) {
                var tags = (pub.dataset.tags || "").split(" ");
                var match = key === "all" || tags.indexOf(key) !== -1;
                pub.hidden = !match;
                if (match) shown++;
            });
            groups.forEach(function (group) {
                group.hidden = !group.querySelector(".pub:not([hidden])");
            });
            chips.forEach(function (chip) {
                chip.setAttribute("aria-pressed", String(chip.dataset.filter === key));
            });
            if (count) {
                count.textContent = key === "all"
                    ? pubs.length + " entries"
                    : shown + " of " + pubs.length;
            }
        }
        chips.forEach(function (chip) {
            chip.addEventListener("click", function () { filter(chip.dataset.filter); });
        });
        filter("all");
    }
})();
