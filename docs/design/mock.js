// Script for the mockups. Add ?theme=home, ?theme=away, or ?theme=third to a page address to set the Theme.
(function () {
  var root = document.documentElement;
  var themes = ["home", "away", "third"];
  var fromAddress = new URLSearchParams(location.search).get("theme");
  var stored = null;
  try {
    stored = localStorage.getItem("theme");
  } catch (error) {}
  var choice = themes.indexOf(fromAddress) >= 0 ? fromAddress : themes.indexOf(stored) >= 0 ? stored : null;
  // With no choice, the device setting selects Home or Away.
  root.dataset.theme = choice || (matchMedia("(prefers-color-scheme: light)").matches ? "away" : "home");

  // Variants for the dev panel: the game bar, and the Manager sign-in. The address wins, then the browser keeps the choice.
  function read(key, fallback) {
    var fromUrl = new URLSearchParams(location.search).get(key);
    if (fromUrl !== null) return fromUrl;
    try {
      var v = localStorage.getItem("mock-" + key);
      if (v !== null) return v;
    } catch (error) {}
    return fallback;
  }
  function save(key, value) {
    try {
      localStorage.setItem("mock-" + key, value);
    } catch (error) {}
  }
  // Recent games: the game bar, cards, a list, or a scoreboard. Only "bar" shows the game bar.
  var legacy = read("bar", null);
  root.dataset.recent = read("recent", legacy === "off" ? "cards" : "bar");
  root.dataset.bar = root.dataset.recent === "bar" ? "on" : "off";
  // Notices. A Recap and a Short are automatic: the site makes them from the YouTube feed. A Recap Notice shows until the
  // next Game starts or a newer Recap is posted. The Short Notice is the newest Short only, until the next Game starts or the
  // next Short. A Manager adds the others. The order of importance: cancel, change, event, recap, short.
  // The mockup panel "notice" row: one example of one kind, or "several" (the Manager's Notices with the automatic ones).
  var NORDER = ["cancel", "change", "event", "recap", "short"];
  var NCLASS = { cancel: "alert", change: "alert", event: "info", recap: "info", short: "info" };
  var NTAG = { cancel: "Cancelled", change: "Time change", event: "Team event", recap: "New Recap", short: "New Short" };
  var NTAB = { cancel: "Cancelled", change: "Change", event: "Event", recap: "Recap", short: "Short" };
  var NEXAMPLE = {
    recap: { key: "recap-airpirates-1115", kind: "recap", text: "The Recap of Ice Pak vs Air Pirates is up.", linkText: "Watch it", link: "game.html", auto: true },
    short: { key: "short-wpOFxpnL_Pg", kind: "short", text: "Ben Smith Puts Ice Pak Ahead · at Night Owls", linkText: "Watch it", link: "game.html", auto: true },
    event: { key: "event-party", kind: "event", text: "End-of-season party on Sat, Dec 19 at 7 PM. Partners and kids are welcome.", linkText: "Details", link: "#" },
    change: { key: "change-yetis", kind: "change", text: "Sun, Nov 22 vs Yetis now starts at 8:15 PM at County Ice Center.", linkText: "Schedule", link: "schedule.html" },
    cancel: { key: "cancel-wild", kind: "cancel", text: "Sun, Dec 6 vs Wild is cancelled. The rink is closed for repairs.", linkText: "Schedule", link: "schedule.html" }
  };
  function nState(key, value) {
    if (value !== undefined) save("nstate-" + key, value);
    return read("nstate-" + key, "new");
  }
  // The Manager's Notices. Before a Manager saves any, the mockup has one example Time change.
  function ownNotices() {
    try {
      var saved = read("nlist", null);
      return saved === null ? [NEXAMPLE.change] : JSON.parse(saved) || [];
    } catch (error) {
      return [];
    }
  }
  // The Notices that show now, most important first. A Notice that this visitor closed is gone.
  function noticeList() {
    var mode = read("nmsg", { info: "recap", alert: "change" }[read("notice", "none")] || "none");
    var all = mode === "multi"
      ? ownNotices().concat([NEXAMPLE.recap, NEXAMPLE.short]).filter(function (n) { return read("nhide-" + n.key, "") !== "1"; })
      : NEXAMPLE[mode] ? [NEXAMPLE[mode]] : [];
    return all
      .filter(function (n) { return nState(n.key) !== "closed"; })
      .sort(function (a, b) { return NORDER.indexOf(a.kind) - NORDER.indexOf(b.kind); });
  }
  // The lead: the most important new Notice, else the most important one. It sets the colours and the look.
  function noticeLead(list) {
    return list.filter(function (n) { return nState(n.key) === "new"; })[0] || list[0] || null;
  }
  function applyNotices() {
    var list = noticeList();
    var lead = noticeLead(list);
    root.dataset.nmode = read("nmsg", "none");
    root.dataset.nmsg = lead ? lead.kind : "none";
    root.dataset.notice = lead ? NCLASS[lead.kind] : "none";
    root.dataset.ncount = String(list.length);
    root.dataset.ngone = "false";
    root.dataset.nread = String(list.every(function (n) { return nState(n.key) === "viewed"; }));
    var fresh = list.some(function (n) { return nState(n.key) === "new"; });
    root.dataset.nview = root.dataset.nstyle !== "auto" ? root.dataset.nstyle : fresh ? (NCLASS[lead.kind] === "alert" ? "card" : "toast") : "side";
    return list;
  }
  root.dataset.nstyle = read("nstyle", "auto");
  applyNotices();
  root.dataset.switcher = read("switcher", "buttons");
  root.dataset.auth = read("auth", "out");
  // Manager style: how a signed-in Manager sees the Manager links. "menu" is the default.
  root.dataset.mstyle = read("mstyle", "menu");
  if (root.dataset.mstyle === "inline") root.dataset.mstyle = "menu";
  root.dataset.panel = read("panel", "open");

  document.addEventListener("DOMContentLoaded", function () {
    var buttons = document.querySelectorAll("[data-theme-choice]");
    function show() {
      buttons.forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.themeChoice === root.dataset.theme));
      });
    }
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        root.dataset.theme = button.dataset.themeChoice;
        try {
          localStorage.setItem("theme", button.dataset.themeChoice);
        } catch (error) {}
        show();
      });
    });
    show();

    // Views: one panel for each button. Add ?view=<name> to the address to open that view.
    var views = document.querySelectorAll("[data-view]");
    var panels = document.querySelectorAll("body [data-panel]");
    var wanted = new URLSearchParams(location.search).get("view");
    views.forEach(function (view) {
      view.addEventListener("click", function () {
        views.forEach(function (other) {
          other.setAttribute("aria-pressed", String(other === view));
        });
        panels.forEach(function (panel) {
          panel.hidden = panel.dataset.panel !== view.dataset.view;
        });
      });
      if (view.dataset.view === wanted) view.click();
    });

    // Stats: the League list shows the seasons of that League, and the Season list opens the season panel.
    var pick = document.querySelector("[data-view-select]");
    if (pick) {
      var all = document.querySelector("[data-view='all']");
      var lg = document.querySelector("[data-league]");
      var showLeague = function (name) {
        Array.prototype.forEach.call(pick.options, function (o, i) {
          if (i) o.hidden = o.disabled = !!name && o.dataset.lg !== name;
        });
      };
      pick.addEventListener("change", function () {
        if (!pick.value) return;
        all.setAttribute("aria-pressed", "false");
        pick.classList.add("on");
        if (lg) { lg.value = pick.selectedOptions[0].dataset.lg; lg.classList.add("on"); showLeague(lg.value); }
        panels.forEach(function (panel) {
          panel.hidden = panel.dataset.panel !== "ls";
        });
      });
      if (lg) lg.addEventListener("change", function () {
        showLeague(lg.value);
        if (!lg.value) return;
        // A new League opens its newest season.
        var first = Array.prototype.find.call(pick.options, function (o) { return o.dataset.lg === lg.value; });
        pick.value = first.value;
        pick.dispatchEvent(new Event("change"));
      });
      all.addEventListener("click", function () {
        pick.classList.remove("on");
        pick.selectedIndex = 0;
        if (lg) { lg.classList.remove("on"); lg.selectedIndex = 0; showLeague(""); }
      });
      if (wanted === "ls") {
        pick.selectedIndex = 1;
        pick.dispatchEvent(new Event("change"));
      }
    }

    // Video: a click opens a pop-out player over the page. The visitor stays on the site.
    function closePop() {
      var pop = document.querySelector(".player-pop");
      if (pop) pop.remove();
    }
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closePop();
    });
    document.querySelectorAll("[data-yt]").forEach(function (frame) {
      frame.addEventListener("click", function () {
        var pop = document.createElement("div");
        pop.className = "player-pop" + (frame.classList.contains("frame") ? " vertical" : "");
        pop.setAttribute("role", "dialog");
        pop.setAttribute("aria-label", "Video player");
        var box = document.createElement("div");
        box.className = "box";
        var close = document.createElement("button");
        close.type = "button";
        close.className = "close";
        close.textContent = "Close";
        close.addEventListener("click", closePop);
        var title = document.createElement("span");
        title.className = "title";
        title.textContent = frame.getAttribute("aria-label") || "Recap";
        box.appendChild(title);
        box.appendChild(close);
        // The artifact viewer does not allow an embedded player, so it shows a mockup player.
        var local = location.protocol === "file:" || location.hostname === "localhost";
        if (local) {
          var player = document.createElement("iframe");
          player.src = "https://www.youtube-nocookie.com/embed/" + frame.dataset.yt + "?autoplay=1&rel=0";
          player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
          player.title = "Video player";
          box.appendChild(player);
        } else {
          var still = frame.querySelector("img").cloneNode();
          box.appendChild(still);
          var bar = document.createElement("span");
          bar.className = "fake-player";
          bar.innerHTML = "<span>❚❚</span><i></i><span>0:12 / 1:04</span>";
          box.appendChild(bar);
        }
        pop.appendChild(box);
        pop.addEventListener("click", function (event) {
          if (event.target === pop) closePop();
        });
        document.body.appendChild(pop);
        close.focus();
      });
    });

    // Manager: each position button turns on or off. At least one stays on.
    document.querySelectorAll(".pos-tg").forEach(function (group) {
      group.addEventListener("click", function (event) {
        var b = event.target.closest("button");
        if (!b) return;
        var on = b.getAttribute("aria-pressed") === "true";
        if (on && group.querySelectorAll('[aria-pressed="true"]').length === 1) return;
        b.setAttribute("aria-pressed", String(!on));
      });
    });

    // A dialog sits at the end of the page, so it covers the sticky header too.
    document.querySelectorAll(".modal").forEach(function (m) {
      document.body.appendChild(m);
    });

    // New season dialog: "New League…" in the League list opens the New League dialog.
    document.querySelectorAll("[data-new-league]").forEach(function (sel) {
      sel.addEventListener("change", function () {
        if (sel.value !== "new") return;
        sel.selectedIndex = 0;
        document.getElementById("new-season").hidden = true;
        document.getElementById("new-league").hidden = false;
      });
    });

    // Manager: open and close a form.
    document.querySelectorAll("[data-open]").forEach(function (button) {
      button.addEventListener("click", function () {
        document.getElementById(button.dataset.open).hidden = false;
      });
    });
    document.querySelectorAll("[data-close]").forEach(function (button) {
      button.addEventListener("click", function () {
        document.getElementById(button.dataset.close).hidden = true;
      });
    });

    // Manager: drag a row to change the priority inside a tier.
    var dragged = null;
    document.querySelectorAll("table[data-sort] tbody").forEach(function (body) {
      body.addEventListener("dragstart", function (event) {
        dragged = event.target.closest("tr");
        dragged.classList.add("dragging");
      });
      body.addEventListener("dragend", function () {
        if (dragged) dragged.classList.remove("dragging");
        body.querySelectorAll("tr").forEach(function (row, i) {
          row.querySelector(".rank").textContent = i + 1;
        });
        dragged = null;
      });
      body.addEventListener("dragover", function (event) {
        var over = event.target.closest("tr");
        if (!dragged || !over || over === dragged || over.parentNode !== body) return;
        event.preventDefault();
        var box = over.getBoundingClientRect();
        body.insertBefore(dragged, event.clientY > box.top + box.height / 2 ? over.nextSibling : over);
      });
    });

    // Roster Builder: drag a Player to a column. The counts and the fees change.
    var board = document.querySelector(".board");
    if (board) {
      var card = null;
      function recount() {
        board.querySelectorAll("[data-drop]").forEach(function (col) {
          col.querySelector(".count").textContent = col.querySelectorAll(".pcard").length;
        });
        var skaters = function (answer) {
          return board.querySelectorAll("[data-drop='" + answer + "'] .pcard:not([data-pos='G'])").length;
        };
        var ft = skaters("full-time");
        var pt = skaters("part-time");
        var fee = Number(document.getElementById("fee").value) * 100 || 0;
        var full = Math.ceil(fee / Math.max(12, ft + pt / 2));
        var money = function (cents) {
          return "$" + Math.floor(cents / 100).toLocaleString("en-US") + "." + String(cents % 100).padStart(2, "0");
        };
        document.getElementById("fee-full").textContent = money(full);
        document.getElementById("fee-part").textContent = money(Math.ceil(full / 2));
        document.getElementById("fee-count").textContent = ft + " + " + pt + "/2";
        var n = ft + pt / 2, used = Math.max(12, n);
        document.getElementById("fee-info").textContent = ft + " full-time Players count as 1 each. " + pt + " part-time Players count as half each (" + pt + "/2 = " + pt / 2 + "). " +
          "Goalies pay no fee and are not counted. That is " + n + " Players. " + (n < 12 ? "The minimum count is 12, so the fee uses 12. " : "") +
          "Full-time fee = " + money(fee) + " ÷ " + used + " = " + money(full) + ", rounded up to the next cent.";
        var count = function (pos) {
          return board.querySelectorAll("[data-drop='full-time'] .pcard[data-pos='" + pos + "'], [data-drop='part-time'] .pcard[data-pos='" + pos + "']").length;
        };
        document.getElementById("targets").textContent =
          "Forwards " + count("F") + " of " + document.getElementById("tf").value +
          " · Defense " + count("D") + " of " + document.getElementById("td").value +
          " · Goalies " + count("G") + " of " + document.getElementById("tg").value;
      }
      board.addEventListener("dragstart", function (event) {
        board.querySelectorAll(".move-row").forEach(function (r) { r.remove(); });
        card = event.target.closest(".pcard");
        if (card) card.classList.add("dragging");
      });
      board.addEventListener("dragend", function () {
        if (card) card.classList.remove("dragging");
        board.querySelectorAll(".over").forEach(function (col) { col.classList.remove("over"); });
        card = null;
        recount();
      });
      board.querySelectorAll("[data-drop]").forEach(function (col) {
        col.addEventListener("dragover", function (event) {
          event.preventDefault();
          col.classList.add("over");
        });
        col.addEventListener("dragleave", function () { col.classList.remove("over"); });
        col.addEventListener("drop", function (event) {
          event.preventDefault();
          if (card) col.querySelector("ul").appendChild(card);
        });
      });
      // Tap a card (or press Enter on it) to move it. A row of buttons opens under the card, one for each other column.
      // A phone has no drag and drop, so this is how a Manager moves a Player there. Drag still works with a mouse.
      var cols = Array.prototype.map.call(board.querySelectorAll("[data-drop]"), function (col) {
        return { key: col.dataset.drop, name: col.querySelector(".col-head b").textContent, el: col };
      });
      function closeMove() {
        board.querySelectorAll(".move-row").forEach(function (r) { r.remove(); });
        board.querySelectorAll(".pcard[aria-expanded='true']").forEach(function (c) { c.setAttribute("aria-expanded", "false"); });
      }
      function openMove(pc) {
        var open = pc.getAttribute("aria-expanded") === "true";
        closeMove();
        if (open) return;
        var here = pc.closest("[data-drop]").dataset.drop;
        var row = document.createElement("li");
        row.className = "move-row";
        row.innerHTML = '<span class="mr-label">Move to</span>' + cols.filter(function (c) { return c.key !== here; })
          .map(function (c) { return '<button type="button" data-to="' + c.key + '">' + c.name + "</button>"; }).join("");
        pc.after(row);
        pc.setAttribute("aria-expanded", "true");
        row.querySelector("button").focus({ preventScroll: true });
        row.addEventListener("click", function (event) {
          var btn = event.target.closest("[data-to]");
          if (!btn) return;
          var to = cols.find(function (c) { return c.key === btn.dataset.to; });
          closeMove();
          to.el.querySelector("ul").appendChild(pc);
          recount();
          pc.classList.remove("flash"); void pc.offsetWidth; pc.classList.add("flash");
          pc.scrollIntoView({ block: "nearest", behavior: "smooth" });
        });
      }
      board.querySelectorAll(".pcard").forEach(function (pc) {
        pc.tabIndex = 0;
        pc.setAttribute("role", "button");
        pc.setAttribute("aria-expanded", "false");
        pc.setAttribute("aria-label", pc.dataset.name + ": move to another column");
      });
      board.addEventListener("click", function (event) {
        var pc = event.target.closest(".pcard");
        if (pc) openMove(pc);
      });
      board.addEventListener("keydown", function (event) {
        var pc = event.target.closest(".pcard");
        if (pc && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openMove(pc); }
        if (event.key === "Escape") closeMove();
      });
      ["fee", "tf", "td", "tg"].forEach(function (id) {
        document.getElementById(id).addEventListener("input", recount);
      });
      recount();
    }

    // Copy the chase message.
    document.querySelectorAll("[data-copy]").forEach(function (button) {
      button.addEventListener("click", function () {
        var text = document.getElementById(button.dataset.copy).textContent;
        var done = function () { button.textContent = "Copied"; };
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
      });
    });

    // Sign-in: the first step asks for the code, the second step signs in.
    document.querySelectorAll("[data-login]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var step2 = form.querySelector(".step2");
        if (step2.hidden) {
          step2.hidden = false;
          step2.querySelector("input").focus();
          return;
        }
        setAuth("in");
        if (/login\.html$/.test(location.pathname)) location.href = "manager-home.html";
      });
    });
    document.querySelectorAll("[data-signout]").forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        setAuth("out");
      });
    });
    // Account menu and floating Manage button: a click opens the list of Manager links. Escape or a click outside closes it.
    document.querySelectorAll(".acct-btn, .mpill-btn, .mgr-dd-btn").forEach(function (btn) {
      var list = document.getElementById(btn.getAttribute("aria-controls"));
      btn.addEventListener("click", function (event) {
        event.stopPropagation();
        var open = list.hidden;
        list.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
      });
    });
    function closeMgrMenus() {
      document.querySelectorAll(".acct-btn, .mpill-btn, .mgr-dd-btn").forEach(function (btn) {
        document.getElementById(btn.getAttribute("aria-controls")).hidden = true;
        btn.setAttribute("aria-expanded", "false");
      });
    }
    document.addEventListener("click", function (event) {
      if (!event.target.closest(".acct-menu, .mpill-menu")) closeMgrMenus();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMgrMenus();
    });
    function setAuth(value) {
      root.dataset.auth = value;
      save("auth", value);
      syncPanel();
    }

    // Phone menu: one button opens the pages, the Theme, and the Manager link.
    var menuBtn = document.querySelector(".menu-btn");
    var menu = document.getElementById("menu");
    if (menuBtn && menu) {
      var openMenu = function (open) {
        menu.hidden = !open;
        menuBtn.setAttribute("aria-expanded", String(open));
        root.classList.toggle("menu-open", open);
      };
      menuBtn.addEventListener("click", function () { openMenu(menu.hidden); });
      menu.querySelectorAll("[data-theme-choice]").forEach(function (b) {
        b.addEventListener("click", function () { if (typeof syncDd === "function") syncDd(); });
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") openMenu(false);
      });
      matchMedia("(min-width: 761px)").addEventListener("change", function (m) { if (m.matches) openMenu(false); });
    }

    // Jerseys: each slot is one jersey of one Player. A slot opens the dialog for that Player and that jersey.
    var aj = document.querySelector("[data-add-jersey]");
    if (aj) {
      var ajPlayer = aj.querySelector("#aj-player"), ajKit = aj.querySelector("#aj-kit"), ajNo = aj.querySelector("#aj-no");
      var ajSize = aj.querySelector("#aj-size"), ajSt = aj.querySelector("#aj-st"), ajTitle = aj.querySelector("#aj-title");
      var stText = { paid: "Owns · paid", owes: "Owns · owes", loan: "On loan" };
      var kitText = { home: "Home", away: "Away", third: "Heritage" };
      var slotOf = function () {
        var row = Array.prototype.find.call(document.querySelectorAll(".jrow"), function (r) { return r.dataset.player === ajPlayer.value; });
        return row && row.querySelector('.jslot[data-kit="' + ajKit.value + '"]');
      };
      var fillNo = function () {
        var slot = slotOf(), kit = ajKit.value;
        var mine = slot ? slot.dataset.no : "";
        var free = Array.prototype.filter.call(document.querySelectorAll('.nboard[data-kit="' + kit + '"] .nb-grid span'), function (x) { return !x.classList.contains("taken"); })
          .map(function (x) { return x.dataset.no; });
        var list = (mine ? [mine] : []).concat(free);
        ajNo.innerHTML = list.map(function (n) { return "<option>" + n + "</option>"; }).join("");
        // A new jersey starts with the Player's number on another jersey, when that number is free.
        var other = slot && !mine && Array.prototype.map.call(slot.closest(".jrow").querySelectorAll(".jslot"), function (x) { return x.dataset.no; })
          .find(function (n) { return n && free.indexOf(n) >= 0; });
        if (other) ajNo.value = other;
        if (slot) {
          ajSize.value = slot.dataset.size;
          ajSt.value = slot.dataset.st === "none" ? "paid" : slot.dataset.st;
          ajTitle.textContent = slot.dataset.st === "none" ? "Add a jersey" : "Change a jersey";
        }
      };
      ajPlayer.addEventListener("change", fillNo);
      ajKit.addEventListener("change", fillNo);
      document.querySelectorAll("[data-open='add-jersey']").forEach(function (b) {
        b.addEventListener("click", function () {
          if (b.classList.contains("jslot")) {
            ajPlayer.value = b.closest(".jrow").dataset.player;
            ajKit.value = b.dataset.kit;
          }
          fillNo();
        });
      });
      // The counts and the number boards come from the slots.
      var recountJ = function () {
        var c = { paid: 0, owes: 0, loan: 0 };
        document.querySelectorAll(".jslot").forEach(function (x) { if (c[x.dataset.st] !== undefined) c[x.dataset.st]++; });
        document.getElementById("jc-out").textContent = c.paid + c.owes + c.loan;
        document.getElementById("jc-owned").textContent = c.paid + c.owes;
        document.getElementById("jc-loan").textContent = c.loan;
        document.getElementById("jc-owes").textContent = c.owes;
        document.querySelectorAll(".nboard").forEach(function (bd) {
          var who = {};
          document.querySelectorAll('.jslot[data-kit="' + bd.dataset.kit + '"]').forEach(function (x) {
            if (x.dataset.no && x.dataset.st !== "none") who[x.dataset.no] = x.closest(".jrow").dataset.player;
          });
          var n = 0;
          bd.querySelectorAll(".nb-grid span").forEach(function (x) {
            var t = who[x.dataset.no];
            x.classList.toggle("taken", !!t);
            if (t) x.title = t; else { x.removeAttribute("title"); n++; }
          });
          bd.querySelector("[data-free-count]").textContent = n;
        });
      };
      aj.addEventListener("submit", function (event) {
        event.preventDefault();
        var slot = slotOf();
        if (slot) {
          var st = ajSt.value, kit = slot.dataset.kit, name = ajPlayer.value;
          slot.dataset.st = st;
          slot.dataset.size = ajSize.value;
          slot.dataset.no = st === "none" ? "" : ajNo.value;
          if (st === "none") {
            slot.innerHTML = '<span class="js-add">+ ' + kitText[kit] + "</span>";
            slot.setAttribute("aria-label", "Add a " + kitText[kit] + " jersey for " + name);
          } else {
            slot.innerHTML = '<span class="js-kit">' + kitText[kit] + '</span><span class="js-no">' + (ajNo.value || "–") + '</span><span class="js-size">' + ajSize.value + '</span><span class="js-st">' + stText[st] + "</span>";
            slot.setAttribute("aria-label", kitText[kit] + " jersey of " + name + ": number " + ajNo.value + ", size " + ajSize.value + ", " + stText[st] + ". Change it");
          }
          slot.classList.remove("flash"); void slot.offsetWidth; slot.classList.add("flash");
        }
        recountJ();
        aj.closest(".modal").hidden = true;
      });
    }

    // + Payment: the dialog shows what the Player owes, and Save changes the row of the Player.
    var payForm = document.querySelector("[data-add-payment]");
    if (payForm) {
      var payRow = null, payData = null;
      var usd = function (c) { return (c < 0 ? "-" : "") + "$" + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
      document.querySelectorAll("[data-pay]").forEach(function (b) {
        b.addEventListener("click", function () {
          var p = b.dataset.pay.split("|");
          payRow = b.closest("tr");
          payData = { name: p[0], season: Number(p[1]), all: Number(p[2]), fee: Number(p[3]) };
          payForm.querySelector("[data-pay-name]").textContent = payData.name;
          payForm.querySelector("[data-pay-season]").textContent = usd(payData.season);
          payForm.querySelector("[data-pay-all]").textContent = usd(payData.all);
          payForm.querySelector("#pay-amt").value = (Math.max(payData.season, 0) / 100).toFixed(2);
          payForm.querySelector("#pay-note").value = "";
        });
      });
      payForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var cents = Math.round(parseFloat(payForm.querySelector("#pay-amt").value.replace(/[$,]/g, "")) * 100) || 0;
        if (payRow && payData) {
          var season = payData.season - cents, all = payData.all - cents, paid = payData.fee - season;
          var td = payRow.children;
          td[1].innerHTML = usd(paid) + ' <span class="muted">of ' + usd(payData.fee) + "</span>";
          td[2].textContent = usd(season);
          td[3].className = "n wide-only bal " + (all > 0 ? "owes" : all < 0 ? "credit" : "zero");
          td[3].textContent = all < 0 ? usd(-all) + " credit" : usd(all);
          td[4].innerHTML = season <= 0 ? '<span class="tag win">Paid</span>' : '<span class="tag">Part paid</span>';
          payRow.querySelector("[data-pay]").dataset.pay = [payData.name, season, all, payData.fee].join("|");
          payRow.classList.remove("flash"); void payRow.offsetWidth; payRow.classList.add("flash");
        }
        payForm.closest(".modal").hidden = true;
      });
    }


    // Theme dropdown: one button that opens a list of the three Themes.
    var dd = document.querySelector(".theme-dd");
    if (dd) {
      var ddBtn = dd.querySelector(".dd-btn");
      var ddMenu = dd.querySelector(".dd-menu");
      var names = { home: "Home", away: "Away", third: "Heritage" };
      var syncDd = function () {
        ddBtn.querySelector(".kit-chip").className = "kit-chip " + root.dataset.theme;
        ddBtn.querySelector(".dd-name").textContent = names[root.dataset.theme];
        ddMenu.querySelectorAll("[data-theme-choice]").forEach(function (o) {
          o.setAttribute("aria-selected", String(o.dataset.themeChoice === root.dataset.theme));
        });
      };
      var openDd = function (open) {
        ddMenu.hidden = !open;
        ddBtn.setAttribute("aria-expanded", String(open));
      };
      ddBtn.addEventListener("click", function () { openDd(ddMenu.hidden); });
      ddMenu.querySelectorAll("[data-theme-choice]").forEach(function (o) {
        o.addEventListener("click", function () {
          root.dataset.theme = o.dataset.themeChoice;
          try {
            localStorage.setItem("theme", o.dataset.themeChoice);
          } catch (error) {}
          openDd(false);
          show();
          syncDd();
          if (typeof syncPanel === "function") syncPanel();
        });
      });
      document.addEventListener("click", function (event) {
        if (!dd.contains(event.target)) openDd(false);
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") openDd(false);
      });
      buttons.forEach(function (b) { b.addEventListener("click", syncDd); });
      syncDd();
    }

    // Dev panel: a bar of mockup settings, as in browser dev tools. It is not part of the design.
    var pages = [["home.html", "Home"], ["schedule.html", "Schedule"], ["stats.html", "Stats"], ["roster.html", "Roster"], ["player.html", "Player"],
      ["game.html", "Game"], ["game-next.html", "Next game"], ["game-sheet-only.html", "Sheet Only"], ["opponent.html", "Opponent"], ["shop.html", "Shop"], ["login.html", "Sign-in"],
      ["manager-home.html", "Mgr: Overview"], ["manager.html", "Mgr: Players"], ["manager-season.html", "Mgr: Seasons"], ["manager-ledger.html", "Mgr: Ledger"], ["manager-jerseys.html", "Mgr: Jerseys"], ["manager-notice.html", "Mgr: Notice"]];
    var here = location.pathname.split("/").pop() || "home.html";
    if (here === "index.html" || here.indexOf(".") < 0) here = "home.html";
    var panel = document.createElement("aside");
    panel.className = "devbar";
    panel.setAttribute("aria-label", "Mockup settings");
    panel.innerHTML =
      '<button type="button" class="dv-toggle" aria-expanded="true" title="Mockup settings">⚙ <span>Mockup</span></button>' +
      '<div class="dv-body">' +
      '<div class="dv-row"><span class="dv-k">page</span><select class="dv-page">' +
      pages.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === here ? " selected" : "") + ">" + p[1] + "</option>"; }).join("") +
      '</select></div>' +
      '<div class="dv-row"><span class="dv-k">theme</span><span class="dv-seg" data-key="theme"><button value="home">home</button><button value="away">away</button><button value="third">heritage</button></span></div>' +
      '<div class="dv-row"><span class="dv-k">switch</span><span class="dv-seg" data-key="switcher"><button value="buttons">buttons</button><button value="dropdown">dropdown</button></span></div>' +
      '<div class="dv-row"><span class="dv-k">recent</span><span class="dv-seg" data-key="recent"><button value="bar">bar</button><button value="cards">cards</button><button value="list">list</button><button value="board">scores</button></span></div>' +
      '<div class="dv-row"><span class="dv-k">notice</span><span class="dv-seg" data-key="nmsg"><button value="none">none</button><button value="recap">recap</button><button value="event">event</button><button value="change">change</button><button value="cancel">cancel</button><button value="multi">several</button></span></div>' +
      '<div class="dv-row"><span class="dv-k">style</span><span class="dv-seg" data-key="nstyle"><button value="auto">auto</button><button value="slim">slim</button><button value="card">card</button><button value="toast">toast</button><button value="side">side tab</button><button value="bottom">bottom</button><button value="stripes">stripes</button></span></div>' +
      '<div class="dv-row"><span class="dv-k">auto</span><button type="button" class="dv-replay">replay the first visit</button><span class="dv-nstate"></span></div>' +
      '<div class="dv-row"><span class="dv-k">manager</span><span class="dv-seg" data-key="auth"><button value="out">signed out</button><button value="in">signed in</button></span></div>' +
      '<div class="dv-row"><span class="dv-k">mgr style</span><span class="dv-seg" data-key="mstyle"><button value="nav">nav</button><button value="menu">menu</button><button value="pill">button</button><button value="strip">strip</button></span></div>' +
      '<p class="dv-note"></p>' +
      '</div>';
    document.body.appendChild(panel);
    function syncPanel() {
      panel.querySelectorAll(".dv-seg").forEach(function (seg) {
        seg.querySelectorAll("button").forEach(function (b) {
          var current = seg.dataset.key === "nmsg" ? root.dataset.nmode : root.dataset[seg.dataset.key];
          b.setAttribute("aria-pressed", String(b.value === current));
        });
      });
      var notes = {
        bar: "Recent: the game bar on each page. Home has no results section.",
        cards: "Recent: no game bar. Home shows three game cards and Next games.",
        list: "Recent: no game bar. Home shows a results list and Next games.",
        board: "Recent: no game bar. Home shows a scoreboard of four Games and Next games."
      };
      var note = notes[root.dataset.recent];
      note += root.dataset.notice === "none" ? " No notice is active, so no notice bar shows." : " A notice is active. The style row sets how it shows.";
      note += root.dataset.auth === "in"
        ? " Signed in: the mgr style row sets how the Manager links show, and the Manager pages open."
        : " Signed out: the Manager pages show the sign-in step.";
      panel.querySelector(".dv-note").textContent = note;
      panel.querySelector(".dv-toggle").setAttribute("aria-expanded", String(root.dataset.panel === "open"));
      show();
    }
    panel.querySelectorAll(".dv-seg").forEach(function (seg) {
      seg.addEventListener("click", function (event) {
        var b = event.target.closest("button");
        if (!b) return;
        var key = seg.dataset.key;
        root.dataset[key] = b.value;
        save(key === "theme" ? "theme-x" : key, b.value);
        if (key === "recent") root.dataset.bar = b.value === "bar" ? "on" : "off";
        if (key === "nmsg") { save("notice", "none"); }
        if (key === "nmsg" || key === "nstyle") { root.dataset.nopen = "false"; startNotice(); }
        if (key === "theme") {
          try {
            localStorage.setItem("theme", b.value);
          } catch (error) {}
        }
        syncPanel();
      });
    });
    panel.querySelector(".dv-page").addEventListener("change", function (event) {
      location.href = event.target.value;
    });
    panel.querySelector(".dv-toggle").addEventListener("click", function () {
      root.dataset.panel = root.dataset.panel === "open" ? "closed" : "open";
      save("panel", root.dataset.panel);
      syncPanel();
    });
    buttons.forEach(function (button) {
      button.addEventListener("click", syncPanel);
    });
    // Notices: one row for each Notice. The card or the toast shows the lead row only, with "+N more".
    // The side tab (the bell on a phone) opens the full list. Each Notice is seen, viewed, and closed on its own.
    var nTimer = null;
    var bar = document.querySelector("[data-notice-bar]");
    var tab = document.querySelector(".nside-tab");
    function esc(text) {
      var span = document.createElement("span");
      span.textContent = text;
      return span.innerHTML;
    }
    function fillNotice() {
      var list = applyNotices();
      if (!bar) return list;
      var lead = noticeLead(list);
      var ordered = lead ? [lead].concat(list.filter(function (n) { return n !== lead; })) : [];
      bar.innerHTML = ordered.map(function (n, i) {
        return '<div class="wrap nrow" data-kind="' + n.kind + '" data-key="' + esc(n.key) + '" data-read="' + (nState(n.key) === "viewed") + '">' +
          '<span class="nicon" aria-hidden="true"></span>' +
          '<span class="nbody"><span class="ntag">' + NTAG[n.kind] + '</span><span class="ntext">' + esc(n.text) + '</span></span>' +
          (n.link ? '<a class="nlink" href="' + esc(n.link) + '">' + esc(n.linkText || "More") + '</a>' : "") +
          (i === 0 && ordered.length > 1 ? '<button type="button" class="nmore">+' + (ordered.length - 1) + ' more</button>' : "") +
          '<button type="button" class="nclose" aria-label="Close this notice">×</button></div>';
      }).join("");
      if (tab) {
        tab.setAttribute("aria-expanded", String(root.dataset.nopen === "true"));
        // The tab is a bell with a count. The text is for screen readers only.
        if (!tab.querySelector(".nst-bell")) {
          tab.insertAdjacentHTML("afterbegin", '<svg class="nst-bell" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7v4.2L3.3 16.6A1 1 0 0 0 4.2 18h15.6a1 1 0 0 0 .9-1.4L19 13.2V9a7 7 0 0 0-7-7zm-2.8 17.5a3 3 0 0 0 5.6 0z"/></svg>');
        }
        tab.querySelector(".nst-text").textContent = list.length > 1 ? list.length + " Notices" : lead ? NTAG[lead.kind] + " notice" : "Notice";
        tab.dataset.count = list.length > 1 ? String(list.length) : "";
      }
      var bellCount = document.querySelectorAll(".nbell");
      bellCount.forEach(function (b) { b.dataset.count = list.length > 1 ? String(list.length) : ""; });
      return list;
    }
    // Side tab and side panel: centred on whole pixels. A half pixel makes the text blurry.
    function placeSide() {
      if (tab) tab.style.top = Math.round((innerHeight - tab.offsetHeight) / 2) + "px";
      if (bar && root.dataset.nview === "side" && !matchMedia("(max-width: 760px)").matches) {
        bar.style.top = Math.round((innerHeight - bar.offsetHeight) / 2) + "px";
      } else if (bar) {
        bar.style.top = "";
      }
    }
    addEventListener("resize", placeSide);
    function openList(open) {
      root.dataset.nopen = String(open);
      var games = document.querySelector(".gamebar");
      var head = games && games.offsetParent ? games : document.querySelector(".site-head");
      if (head) root.style.setProperty("--head-h", head.getBoundingClientRect().bottom + "px");
      document.querySelectorAll(".nbell, .nside-tab").forEach(function (b) { b.setAttribute("aria-expanded", String(open)); });
      placeSide();
    }
    document.querySelectorAll(".nside-tab, .nbell").forEach(function (opener) {
      opener.addEventListener("click", function (event) {
        event.stopPropagation();
        openList(root.dataset.nopen !== "true");
      });
    });
    function startNotice() {
      clearTimeout(nTimer);
      var list = fillNotice();
      var fresh = list.filter(function (n) { return nState(n.key) === "new"; });
      if (root.dataset.nstyle === "auto" && fresh.length) {
        fresh.forEach(function (n) { nState(n.key, "seen"); });
        if (root.dataset.notice !== "alert") nTimer = setTimeout(dockToast, 8000);
      }
      showState();
    }
    // The toast flies to the right edge (the bell on a phone) and shrinks into the side tab. Then the tab moves once.
    function dockToast() {
      var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      var finish = function () {
        root.dataset.nview = "side";
        showState();
        var bellEl = document.querySelector(".nbell");
        if (bellEl && bellEl.offsetParent && !still && bellEl.animate) {
          bellEl.animate([
            { transform: "scale(1.3) rotate(-14deg)" },
            { transform: "scale(1.1) rotate(12deg)", offset: 0.35 },
            { transform: "scale(1) rotate(0)" }
          ], { duration: 700, easing: "ease-out" });
        } else if (tab && !still && tab.animate) {
          tab.animate([{ transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 650, easing: "cubic-bezier(0.3, 1.6, 0.5, 1)" });
        }
      };
      if (!bar || still || !bar.animate) { finish(); return; }
      var r = bar.getBoundingClientRect();
      var bell = document.querySelector(".nbell");
      var phone = matchMedia("(max-width: 760px)").matches && bell && bell.offsetParent;
      var tx = innerWidth - 18, ty = innerHeight / 2;
      if (phone) { var br = bell.getBoundingClientRect(); tx = br.left + br.width / 2; ty = br.top + br.height / 2; }
      var dx = tx - (r.left + r.width / 2);
      var dy = ty - (r.top + r.height / 2);
      bar.animate([
        { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "0" },
        { transform: "translate(" + dx * 0.55 + "px, " + dy * 0.35 + "px) scale(0.55)", opacity: 0.9, borderRadius: "12px", offset: 0.55 },
        { transform: "translate(" + dx + "px, " + dy + "px) scale(0.08)", opacity: 0, borderRadius: "40px" }
      ], { duration: 700, easing: "cubic-bezier(0.55, 0, 0.35, 1)" }).onfinish = finish;
    }
    function showState() {
      placeSide();
      var out = document.querySelector(".dv-nstate");
      if (out) out.textContent = root.dataset.notice !== "none" ? "now: " + root.dataset.nview + " · " + root.dataset.ncount + " active" : "";
    }
    if (bar) bar.addEventListener("click", function (event) {
      var row = event.target.closest(".nrow");
      if (!row) return;
      if (event.target.closest(".nlink")) nState(row.dataset.key, "viewed");
      if (event.target.closest(".nmore")) {
        clearTimeout(nTimer);
        root.dataset.nview = "side";
        openList(true);
        showState();
      }
      if (event.target.closest(".nclose")) {
        clearTimeout(nTimer);
        nState(row.dataset.key, "closed");
        var popup = root.dataset.nview !== "side";
        fillNotice();
        // After a close in the card or the toast, the other Notices wait in the side tab.
        if (popup && root.dataset.notice !== "none") root.dataset.nview = "side";
        if (root.dataset.notice === "none") openList(false);
        // Phone: the game bar comes back in the place of the closed card, with a short slide.
        var gbar = document.querySelector(".gamebar");
        if (gbar && popup) { gbar.classList.remove("bar-back"); void gbar.offsetWidth; gbar.classList.add("bar-back"); }
        showState();
        syncPanel();
      }
    });
    document.addEventListener("click", function (event) {
      if (root.dataset.nopen === "true" && !event.target.closest("[data-notice-bar], .nside-tab, .nbell")) openList(false);
    });
    var replay = document.querySelector(".dv-replay");
    if (replay) replay.addEventListener("click", function () {
      Object.keys(NEXAMPLE).forEach(function (k) { save("nstate-" + NEXAMPLE[k].key, "new"); });
      ownNotices().forEach(function (n) { save("nstate-" + n.key, "new"); });
      root.dataset.nopen = "false";
      startNotice();
      syncPanel();
    });
    startNotice();
    syncPanel();

    // Manager Notice page: the Manager's Notices, and the automatic ones. "several" in the mockup panel shows them all.
    var nForm = document.querySelector("[data-notice-form]");
    var nRows = document.querySelector("[data-notice-rows]");
    function drawAdmin() {
      if (!nRows) return;
      var own = ownNotices();
      var auto = [NEXAMPLE.recap, NEXAMPLE.short];
      var row = function (n, isAuto) {
        var hidden = read("nhide-" + n.key, "") === "1";
        return '<tr data-key="' + esc(n.key) + '"><td><span class="ntag-mini" data-kind="' + n.kind + '">' + NTAG[n.kind] + '</span></td>' +
          '<td>' + esc(n.text) + (n.link ? ' <small class="muted">→ ' + esc(n.linkText || n.link) + '</small>' : "") + '</td>' +
          '<td class="muted">' + (isAuto ? (n.kind === "recap" ? "Until the next Game starts or a newer Recap" : "Until the next Game starts or the next Short") : (n.ends ? "Until " + esc(n.ends) : "Until removed")) + '</td>' +
          '<td class="n">' + (isAuto
            ? '<button type="button" class="ghost small" data-auto-toggle>' + (hidden ? "Show it" : "Remove early") + '</button>'
            : '<button type="button" class="ghost small" data-edit>Edit</button> <button type="button" class="ghost small" data-remove>Remove</button>') + '</td></tr>';
      };
      nRows.innerHTML = own.map(function (n) { return row(n, false); }).join("") + auto.map(function (n) { return row(n, true); }).join("");
    }
    if (nRows) nRows.addEventListener("click", function (event) {
      var tr = event.target.closest("tr");
      if (!tr) return;
      if (event.target.closest("[data-edit]")) {
        var n = ownNotices().filter(function (x) { return x.key === tr.dataset.key; })[0];
        if (n && nForm) editNotice(n);
        return;
      }
      if (event.target.closest("[data-remove]")) {
        save("nlist", JSON.stringify(ownNotices().filter(function (n) { return n.key !== tr.dataset.key; })));
      }
      if (event.target.closest("[data-auto-toggle]")) {
        save("nhide-" + tr.dataset.key, read("nhide-" + tr.dataset.key, "") === "1" ? "" : "1");
      }
      save("nmsg", "multi");
      drawAdmin();
      fillNotice();
      syncPanel();
    });
    // Edit: the form takes the Notice. Save keeps its place and its state for visitors, unless "Announce it again" is on.
    var editing = null;
    function setEditing(key) {
      editing = key;
      var on = key !== null;
      document.querySelector("[data-notice-title]").textContent = on ? "Edit the Notice" : "Add a Notice";
      document.querySelector("[data-notice-submit]").textContent = on ? "Save the changes" : "Add the Notice";
      document.querySelector("[data-notice-cancel]").hidden = !on;
      document.querySelector("[data-edit-only]").hidden = !on;
      nForm.elements.again.checked = false;
    }
    function editNotice(n) {
      var f = nForm.elements;
      f.kind.value = n.kind;
      f.text.value = n.text;
      f.linkText.value = n.linkText || "";
      f.linkUrl.value = n.link || "";
      f.endsOn.value = n.ends || "";
      setEditing(n.key);
      nForm.scrollIntoView({ behavior: "smooth", block: "center" });
      f.text.focus();
    }
    if (nForm) {
      document.querySelector("[data-notice-cancel]").addEventListener("click", function () {
        nForm.reset();
        setEditing(null);
      });
      nForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var f = nForm.elements;
        var n = {
          key: editing && !f.again.checked ? editing : "m" + Date.now(),
          kind: f.kind.value,
          text: f.text.value.trim(),
          linkText: f.linkText.value.trim(),
          link: f.linkUrl.value.trim(),
          ends: f.endsOn.value
        };
        var list = ownNotices();
        var at = list.map(function (x) { return x.key; }).indexOf(editing);
        if (editing !== null && at >= 0) list[at] = n;
        else list.push(n);
        save("nlist", JSON.stringify(list));
        setEditing(null);
        save("nmsg", "multi");
        save("nstyle", "auto");
        var done = document.querySelector("[data-notice-saved]");
        if (done) done.hidden = false;
        drawAdmin();
        fillNotice();
        syncPanel();
      });
    }
    drawAdmin();

    // Schedule calendar: one panel for each month.
    var months = Array.prototype.slice.call(document.querySelectorAll("[data-month]"));
    var prev = document.querySelector("[data-step='-1']");
    var next = document.querySelector("[data-step='1']");
    function month(index) {
      months.forEach(function (panel, i) {
        panel.hidden = i !== index;
      });
      prev.disabled = index === 0;
      next.disabled = index === months.length - 1;
      prev.dataset.at = next.dataset.at = index;
      document.querySelector("[data-month-name]").textContent = months[index].dataset.name;
    }
    if (months.length) {
      [prev, next].forEach(function (button) {
        button.addEventListener("click", function () {
          month(Number(button.dataset.at) + Number(button.dataset.step));
        });
      });
      var start = months.findIndex(function (panel) {
        return panel.dataset.month === (new URLSearchParams(location.search).get("month") || "current");
      });
      month(start < 0 ? months.length - 1 : start);
    }
  });
})();

// Player Bank: a click on a Manager note shows the full text or one line
document.addEventListener("click", (ev) => {
  const b = ev.target.closest(".pnote");
  if (!b) return;
  b.setAttribute("aria-expanded", b.getAttribute("aria-expanded") === "true" ? "false" : "true");
});

// Add a Player and Edit the Player: one form. "Add a Player" puts a new row at the end of the chosen tier.
// A click on a Player's name opens the same form with the values of that row; Save changes the row.
document.addEventListener("DOMContentLoaded", () => {
  const f = document.getElementById("add-player");
  if (!f) return;
  const $ = (id) => f.querySelector("#" + id);
  const head = f.querySelector("h2"), save = f.querySelector("button[type=submit]");
  const fpos = f.querySelectorAll(".pos-tg button");
  let editRow = null;
  const initials = (name) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const tbodies = () => [...document.querySelectorAll("table.bank tbody")];
  function setNote(tr, note) {
    tr.querySelector(".pnote")?.remove();
    if (!note) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "pnote"; b.title = "Manager note";
    b.setAttribute("aria-expanded", "false"); b.textContent = note;
    tr.querySelector("td.name").append(b);
  }
  function recountTiers() {
    tbodies().forEach((tb) => {
      [...tb.rows].forEach((r, i) => { const rk = r.querySelector(".rank"); if (rk) rk.textContent = i + 1; });
      const h = tb.closest("section").querySelector("h2 small"); if (h) h.textContent = `(${tb.rows.length})`;
    });
  }
  function mode(edit) {
    head.textContent = edit ? "Edit the Player" : "Add a Player";
    save.textContent = edit ? "Save changes" : "Save the Player";
  }
  // "Add a Player" opens the form empty, in add mode.
  document.querySelectorAll("[data-open='add-player']").forEach((btn) => btn.addEventListener("click", () => {
    editRow = null; mode(false); f.reset();
    fpos.forEach((b, i) => b.setAttribute("aria-pressed", String(i === 0)));
  }));
  // A click on a name opens the form in edit mode.
  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("table.bank td.name .who a");
    if (!link) return;
    ev.preventDefault();
    editRow = link.closest("tr");
    const parts = link.textContent.trim().split(/\s+/);
    $("ap-first").value = parts[0];
    $("ap-last").value = parts.slice(1).join(" ");
    $("ap-tier").selectedIndex = tbodies().indexOf(editRow.parentElement);
    $("ap-no").value = editRow.querySelector(".no-in")?.value || "";
    $("ap-note").value = editRow.querySelector(".pnote")?.textContent || "";
    const rowPos = [...editRow.querySelectorAll(".pos-tg button")].map((b) => b.getAttribute("aria-pressed"));
    fpos.forEach((b, i) => b.setAttribute("aria-pressed", rowPos[i] || "false"));
    mode(true);
    f.hidden = false;
    f.scrollIntoView({ block: "start", behavior: "smooth" });
    $("ap-first").focus({ preventScroll: true });
  });
  f.addEventListener("submit", () => {
    const name = `${$("ap-first").value.trim()} ${$("ap-last").value.trim()}`.trim();
    const tb = tbodies()[$("ap-tier").selectedIndex];
    if (!name || !tb || !tb.rows[0]) return;
    const no = $("ap-no").value.trim();
    const note = $("ap-note").value.trim();
    let tr = editRow;
    if (!tr) {
      tr = tb.rows[0].cloneNode(true);
      tr.querySelectorAll("td.muted").forEach((td) => { td.textContent = "–"; });
      const bal = tr.querySelector(".bal"); if (bal) { bal.textContent = "$0.00"; bal.className = "n bal zero"; }
    }
    tr.querySelector("td.name .who a").textContent = name;
    tr.querySelector(".av").textContent = no || initials(name);
    const ni = tr.querySelector(".no-in"); if (ni) ni.value = no;
    const pos = [...fpos].map((b) => b.getAttribute("aria-pressed"));
    tr.querySelectorAll(".pos-tg button").forEach((b, i) => b.setAttribute("aria-pressed", pos[i]));
    const tierSel = tr.querySelector("td select"); if (tierSel) tierSel.value = $("ap-tier").value;
    setNote(tr, note);
    // A new row, or a row whose tier changed, goes to the end of its tier.
    if (tr.parentElement !== tb) tb.append(tr);
    recountTiers();
    tr.classList.remove("flash"); void tr.offsetWidth; tr.classList.add("flash");
    tr.scrollIntoView({ block: "center" });
    editRow = null;
    mode(false);
    f.reset();
  });
});

// Season settings: "Lock the fee" makes the fee final; "Unlock the fee" undoes it in the mockup
document.addEventListener("DOMContentLoaded", () => {
  const b = document.querySelector("[data-lock]");
  if (!b) return;
  const card = b.closest(".settings"), tag = document.getElementById("lock-tag");
  b.addEventListener("click", () => {
    const on = !card.classList.contains("locked");
    card.classList.toggle("locked", on);
    card.querySelectorAll("input").forEach((i) => { i.disabled = on; });
    tag.textContent = on ? "Fee locked Nov 17" : "Fee not locked";
    tag.classList.toggle("locked", on);
    b.textContent = on ? "Unlock the fee" : "Lock the fee";
    b.className = on ? "ghost" : "button";
  });
});

// Ledger: "Edit" on a row opens the transaction dialog with the values of that row. Save changes the row; Delete removes it.
document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("[data-tx-form]");
  const table = document.querySelector("table.ledger");
  if (!form || !table) return;
  const modal = form.closest(".modal");
  const $ = (id) => form.querySelector("#" + id);
  const title = $("nl-title"), save = $("tx-save"), del = form.querySelector("[data-tx-delete]");
  const kinds = { Charge: "owes", Payment: "pay", "League Fee": "out", Expense: "out", Income: "in" };
  const usd = (c) => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  let editRow = null;

  // The cells of a row, built from the values of a transaction.
  function cells(t) {
    const [y, m, d] = t.date.split("-").map(Number);
    const c = t.amt, k = t.kind, dash = '<td class="n muted">–</td>';
    const owes = k === "Charge" ? `<td class="n">${usd(c)}</td>` : dash;
    const paid = k === "Payment" ? `<td class="n">${usd(c)}</td>` : dash;
    // The Team Fund as in an account book: money out is red and in parentheses.
    const fund = k === "Payment" || k === "Income" ? `<td class="n fund-amt">${usd(c)}</td>` : k === "League Fee" || k === "Expense" ? `<td class="n fund-amt neg">(${usd(c)})</td>` : dash;
    const sub = k === "Payment" ? t.method : t.note;
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(y, m - 1, d).getDay()];
    return `<td class="date">${wd}, ${months[m - 1]} ${d}<small>${y}</small></td><td><span class="tag k-${kinds[k]}">${k}</span></td>` +
      `<td class="name">${esc(t.who)}<small>${esc(sub)}</small></td><td class="muted wide-only">${esc(t.season)}</td>${owes}${paid}${fund}` +
      `<td class="n tx-cell"><button type="button" class="ghost small tx-edit" aria-label="Edit the transaction of ${esc(t.who)}, ${months[m - 1]} ${d}">Edit</button></td>`;
  }
  function setRow(tr, t) {
    Object.entries(t).forEach(([key, v]) => { tr.dataset[key] = v; });
    tr.innerHTML = cells(t);
    tr.classList.remove("flash"); void tr.offsetWidth; tr.classList.add("flash");
  }
  function mode(edit) {
    title.textContent = edit ? "Edit the transaction" : "Add a transaction";
    save.textContent = edit ? "Save changes" : "Save the transaction";
    del.hidden = !edit;
    del.textContent = "Delete the transaction";
    del.classList.remove("confirm");
  }
  // "Add a transaction" opens the dialog in add mode.
  document.querySelectorAll("[data-open='new-line']").forEach((b) => b.addEventListener("click", () => { editRow = null; mode(false); }));
  // "Edit" fills the fields from the row and opens the dialog.
  table.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".tx-edit");
    if (!btn) return;
    editRow = btn.closest("tr");
    const t = editRow.dataset;
    $("nl-kind").value = t.kind;
    $("nl-date").value = t.date;
    $("nl-who").value = t.who;
    $("nl-season").value = [...$("nl-season").options].some((o) => o.value === t.season) ? t.season : $("nl-season").options[0].value;
    $("nl-amt").value = (Number(t.amt) / 100).toFixed(2);
    if (t.method) $("nl-method").value = t.method;
    $("nl-note").value = t.note;
    mode(true);
    modal.hidden = false;
    $("nl-amt").focus();
  });
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const t = {
      date: $("nl-date").value, kind: $("nl-kind").value, season: $("nl-season").value, who: $("nl-who").value.trim(),
      method: $("nl-kind").value === "Payment" ? $("nl-method").value : "", note: $("nl-kind").value === "Payment" ? "" : $("nl-note").value.trim(),
      amt: String(Math.round(parseFloat($("nl-amt").value.replace(/[$,]/g, "")) * 100) || 0)
    };
    if (editRow) setRow(editRow, t);
    else { const tr = document.createElement("tr"); table.tBodies[0].prepend(tr); setRow(tr, t); }
    editRow = null;
    modal.hidden = true;
  });
  // Delete asks once more in the same button, then removes the row.
  del.addEventListener("click", () => {
    if (!editRow) return;
    if (!del.classList.contains("confirm")) { del.classList.add("confirm"); del.textContent = "Delete it? Select again"; return; }
    editRow.remove();
    editRow = null;
    modal.hidden = true;
  });
});
