(function () {
  "use strict";

  const RAW = window.APP_DATA;
  if (!RAW) return;

  const STUDENTS = Array.isArray(RAW.students) ? RAW.students : [RAW];

  const state = {
    studentIdx: 0,
    openStudentIdx: 0, // which Student accordion is expanded
    unitIdx: 0,
    subTab: "presentation", // presentation | interview
    mobileMenuOpen: false,
    speechRate: 1.0,
    repeatOne: false,
    playlist: [],
    playlistIdx: -1,
    activeMeta: null
  };

  const audio = new Audio();
  audio.preload = "auto";
  audio.volume = 1.0;

  function setPreservePitch(el) {
    if ("preservesPitch" in el) el.preservesPitch = true;
    else if ("mozPreservesPitch" in el) el.mozPreservesPitch = true;
    else if ("webkitPreservesPitch" in el) el.webkitPreservesPitch = true;
  }
  setPreservePitch(audio);

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function getStudent() {
    return STUDENTS[state.studentIdx];
  }

  function getDict() {
    return getStudent().dictionary;
  }

  function getUnit() {
    return getStudent().units[state.unitIdx];
  }

  function wordAudioPath(wordKey) {
    const u = getUnit();
    const dict = getDict();
    if (u.wordAudio && u.wordAudio[wordKey]) return u.wordAudio[wordKey];
    return dict[wordKey] ? dict[wordKey].audio : null;
  }

  function linkify(text) {
    const safe = escapeHtml(text);
    const dict = getDict();
    return safe.replace(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g, (match) => {
      const k = match.toLowerCase();
      if (dict[k]) {
        return `<span class="word-chip" data-word="${k}">${match}</span>`;
      }
      return match;
    });
  }

  // ===== AUDIO ENGINE =====
  function stopAudio() {
    audio.pause();
    audio.currentTime = 0;
    state.playlist = [];
    state.playlistIdx = -1;
    state.activeMeta = null;
    clearHighlights();
    updatePlayer();
  }

  function playTrack(src, label, meta, rate) {
    if (!src) return;
    audio.pause();
    audio.currentTime = 0;
    state.playlist = [{ src, label, meta: meta || null }];
    state.playlistIdx = 0;
    loadCurrent(rate != null ? rate : 1.0);
  }

  function playPlaylist(items, rate) {
    if (!items.length) return;
    audio.pause();
    audio.currentTime = 0;
    state.playlist = items;
    state.playlistIdx = 0;
    loadCurrent(rate != null ? rate : 1.0);
  }

  function loadCurrent(rate) {
    const item = state.playlist[state.playlistIdx];
    if (!item) return;
    state.activeMeta = item.meta || null;
    audio.src = item.src;
    setPreservePitch(audio);
    audio.playbackRate = rate || 1.0;
    audio.play().catch(() => {});
    applyHighlights();
    updatePlayer();
  }

  audio.addEventListener("timeupdate", () => {
    document.getElementById("p-cur").textContent = formatTime(audio.currentTime);
    document.getElementById("p-dur").textContent = formatTime(audio.duration);
    const prog = document.getElementById("p-progress");
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      prog.value = String((audio.currentTime / audio.duration) * 100);
    }
  });

  audio.addEventListener("loadedmetadata", () => {
    document.getElementById("p-dur").textContent = formatTime(audio.duration);
  });

  audio.addEventListener("play", updatePlayer);
  audio.addEventListener("pause", updatePlayer);

  audio.addEventListener("ended", () => {
    if (state.repeatOne) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    if (state.playlist.length > 1 && state.playlistIdx < state.playlist.length - 1) {
      state.playlistIdx += 1;
      const rate = state.activeMeta && state.activeMeta.kind === "sent" ? state.speechRate : 1.0;
      loadCurrent(rate);
      return;
    }
    clearHighlights();
    updatePlayer();
  });

  function clearHighlights() {
    document.querySelectorAll(".active-sent, .playing").forEach((el) => {
      el.classList.remove("active-sent", "playing");
    });
  }

  function applyHighlights() {
    clearHighlights();
    const m = state.activeMeta;
    if (!m) return;
    if (m.kind === "sent") {
      const el = document.querySelector(`.speech-sent[data-sidx="${m.index}"]`);
      if (el) {
        el.classList.add("active-sent");
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    } else if (m.kind === "turn") {
      const el = document.querySelector(`.turn[data-turn="${m.role}-${m.index}"]`);
      if (el) {
        el.classList.add("playing");
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }

  function updatePlayer() {
    const item = state.playlist[state.playlistIdx];
    document.getElementById("p-label").textContent = item
      ? item.label
      : "Nhấn Play hoặc click vào bất kỳ từ nào để nghe";
    const playBtn = document.getElementById("p-play");
    playBtn.textContent = !audio.paused && audio.src ? "⏸" : "▶";
    document.getElementById("p-repeat").classList.toggle("active", state.repeatOne);
  }

  // ===== WORD CLICK POPOVER =====
  function pronounceWord(wordKey) {
    const e = getDict()[wordKey];
    if (!e) return;
    playTrack(wordAudioPath(wordKey), `${wordKey} (${e.ipa})`, { kind: "word" }, 1.0);

    document.getElementById("pop-word").textContent = wordKey;
    document.getElementById("pop-ipa").textContent = e.ipa;
    document.getElementById("pop-pos").textContent = e.pos;
    document.getElementById("pop-vi").textContent = e.vi;
    document.getElementById("pop-speak").onclick = () => pronounceWord(wordKey);
    document.getElementById("dict-popover").classList.add("open");
  }

  function closePopover() {
    document.getElementById("dict-popover").classList.remove("open");
  }

  // ===== DICTIONARY MODAL =====
  function renderModalList(query) {
    const dict = getDict();
    const q = (query || "").trim().toLowerCase();
    const keys = Object.keys(dict)
      .sort()
      .filter((k) => !q || k.includes(q) || dict[k].vi.toLowerCase().includes(q));

    const list = document.getElementById("modal-list");
    list.innerHTML = keys
      .map((k) => {
        const e = dict[k];
        return `
        <div class="dict-item" data-word="${escapeHtml(k)}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${escapeHtml(k)}</strong>
            <span>🔊</span>
          </div>
          <div class="ipa">${escapeHtml(e.ipa)}</div>
          <div style="font-size:0.86rem;color:var(--muted);margin-top:2px;">${escapeHtml(e.vi)}</div>
        </div>`;
      })
      .join("");
  }

  // ===== RENDER ACCORDION NAVIGATION (STUDENT -> CHILD UNITS) =====
  function renderNavigation() {
    const st = getStudent();
    const u = getUnit();

    // Update header brand
    const titleEl = document.getElementById("brand-title");
    const iconEl = document.getElementById("brand-icon");
    if (titleEl) titleEl.textContent = st.studentName;
    if (iconEl && st.icon) iconEl.textContent = st.icon;

    // Update mobile picker button
    const mBtn = document.getElementById("mobile-picker-btn");
    const mText = document.getElementById("mobile-picker-text");
    const sidebar = document.getElementById("sidebar");
    if (mBtn && mText) {
      mText.textContent = `${st.icon || "🎓"} ${st.studentName}  ›  ${u.shortTitle}`;
      mBtn.classList.toggle("open", state.mobileMenuOpen);
    }
    if (sidebar) {
      sidebar.classList.toggle("mobile-open", state.mobileMenuOpen);
    }

    // Build accordion tree
    const acc = document.getElementById("accordion-list");
    if (!acc) return;

    acc.innerHTML = STUDENTS.map((student, sIdx) => {
      const isOpen = state.openStudentIdx === sIdx;
      const isActiveStudent = state.studentIdx === sIdx;
      const unitsHtml = student.units
        .map((unit, uIdx) => {
          const isActiveUnit = isActiveStudent && state.unitIdx === uIdx;
          return `
            <button class="unit-child-btn ${isActiveUnit ? "active" : ""}" data-sidx="${sIdx}" data-uidx="${uIdx}" type="button">
              <span class="unit-pill">U${unit.unitNumber}</span>
              <span>${escapeHtml(unit.shortTitle.replace(/^Unit \d+\s*[–-]\s*/, ""))}</span>
            </button>`;
        })
        .join("");

      return `
        <div class="acc-group ${isOpen ? "open" : ""} ${isActiveStudent ? "active-student" : ""}">
          <button class="acc-trigger" data-toggle-sidx="${sIdx}" type="button" aria-expanded="${isOpen}">
            <span class="acc-trigger-left">
              <span>${escapeHtml(student.icon || "🎓")}</span>
              <span>${escapeHtml(student.studentName)}</span>
            </span>
            <span class="acc-chevron">▼</span>
          </button>
          <div class="acc-children">${unitsHtml}</div>
        </div>`;
    }).join("");

    acc.querySelectorAll(".acc-trigger").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sIdx = Number(btn.dataset.toggleSidx);
        // Toggle open/close dropdown for this student
        state.openStudentIdx = state.openStudentIdx === sIdx ? -1 : sIdx;
        renderNavigation();
      });
    });

    acc.querySelectorAll(".unit-child-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopAudio();
        closePopover();
        state.studentIdx = Number(btn.dataset.sidx);
        state.openStudentIdx = state.studentIdx;
        state.unitIdx = Number(btn.dataset.uidx);
        state.mobileMenuOpen = false;
        renderAll();
      });
    });
  }

  function renderSubTabs() {
    const el = document.getElementById("sub-tabs");
    el.innerHTML = `
      <button class="sub-tab ${state.subTab === "presentation" ? "active" : ""}" data-st="presentation" type="button">🎤 Presentation</button>
      <button class="sub-tab ${state.subTab === "interview" ? "active" : ""}" data-st="interview" type="button">👩‍🏫 Interview</button>
    `;
    el.querySelectorAll(".sub-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopAudio();
        closePopover();
        state.subTab = btn.dataset.st;
        renderSubTabs();
        renderContent();
      });
    });
  }

  function renderPresentation() {
    const u = getUnit();
    const paraMap = new Map();
    u.sentences.forEach((s, idx) => {
      if (!paraMap.has(s.paragraphIndex)) paraMap.set(s.paragraphIndex, []);
      paraMap.get(s.paragraphIndex).push({ ...s, idx });
    });

    const parasHtml = Array.from(paraMap.values())
      .map((group) => {
        const inner = group
          .map(
            (s) =>
              `<span class="speech-sent" data-sidx="${s.idx}"><button class="sent-play" data-sidx="${s.idx}" type="button" title="Nghe câu ${s.idx + 1}">▶</button>${linkify(s.text)}</span> `
          )
          .join("");
        return `<div class="speech-para">${inner}</div>`;
      })
      .join("");

    const el = document.getElementById("content-area");
    el.innerHTML = `
      <div class="card">
        <div class="card-top">
          <div>
            <div class="topic-title">${escapeHtml(u.header)} – ${escapeHtml(u.topic)}</div>
            <div class="topic-hint">Nhấn ▶ trước mỗi câu để nghe từng câu, hoặc chạm vào bất kỳ từ nào để nghe phát âm &amp; xem nghĩa.</div>
          </div>
          <div class="action-row">
            <button id="btn-play-speech" class="btn btn-primary" type="button">▶ Play Full</button>
            <button id="btn-stop-speech" class="btn btn-stop" type="button">⏹ Stop</button>
            <select id="speech-speed" class="speed-select" title="Tốc độ đọc">
              <option value="0.75" ${state.speechRate === 0.75 ? "selected" : ""}>0.75x</option>
              <option value="0.85" ${state.speechRate === 0.85 ? "selected" : ""}>0.85x</option>
              <option value="1" ${state.speechRate === 1 ? "selected" : ""}>1.0x</option>
              <option value="1.15" ${state.speechRate === 1.15 ? "selected" : ""}>1.15x</option>
            </select>
          </div>
        </div>
        <div id="speech-paras" class="speech-paras">${parasHtml}</div>
      </div>
    `;

    document.getElementById("btn-play-speech").addEventListener("click", () => {
      const queue = u.sentences.map((s, idx) => ({
        src: s.audio,
        label: `Unit ${u.unitNumber} – Sentence ${idx + 1}/${u.sentences.length}`,
        meta: { kind: "sent", index: idx }
      }));
      playPlaylist(queue, state.speechRate);
    });

    document.getElementById("btn-stop-speech").addEventListener("click", stopAudio);

    document.getElementById("speech-speed").addEventListener("change", (ev) => {
      state.speechRate = Number(ev.target.value) || 1.0;
      setPreservePitch(audio);
      audio.playbackRate = state.speechRate;
    });

    document.getElementById("speech-paras").addEventListener("click", (ev) => {
      const pbtn = ev.target.closest(".sent-play");
      if (pbtn) {
        const idx = Number(pbtn.dataset.sidx);
        const s = u.sentences[idx];
        playTrack(s.audio, `Unit ${u.unitNumber} – Sentence ${idx + 1}/${u.sentences.length}`, { kind: "sent", index: idx }, state.speechRate);
        return;
      }
      const chip = ev.target.closest(".word-chip");
      if (chip) pronounceWord(chip.dataset.word);
    });
  }

  function renderInterview() {
    const u = getUnit();
    const qaHtml = u.interview
      .map(
        (qa, idx) => `
      <div class="qa-item">
        <div class="qa-badge">Question ${idx + 1} / ${u.interview.length}</div>
        <div class="turn teacher" data-turn="teacher-${idx}">
          <div class="turn-body">
            <div class="turn-role">👩‍🏫 TEACHER</div>
            <div class="turn-text">${linkify(qa.teacher)}</div>
          </div>
          <button class="btn btn-primary turn-play" data-role="teacher" data-idx="${idx}" type="button">▶ Play</button>
        </div>
        <div class="turn student" data-turn="student-${idx}">
          <div class="turn-body">
            <div class="turn-role">🎓 STUDENT</div>
            <div class="turn-text">${linkify(qa.student)}</div>
          </div>
          <button class="btn btn-success turn-play" data-role="student" data-idx="${idx}" type="button">▶ Play</button>
        </div>
      </div>`
      )
      .join("");

    const el = document.getElementById("content-area");
    el.innerHTML = `
      <div class="card">
        <div class="card-top">
          <div>
            <div class="topic-title">${escapeHtml(u.header)} – Teacher's Interview</div>
            <div class="topic-hint">Nhấn ▶ để nghe từng lượt, hoặc chạm vào bất kỳ từ nào để nghe phát âm &amp; xem nghĩa.</div>
          </div>
          <div class="action-row">
            <button id="btn-play-iv" class="btn btn-primary" type="button">▶ Play All</button>
            <button id="btn-stop-iv" class="btn btn-stop" type="button">⏹ Stop</button>
          </div>
        </div>
        <div id="qa-list" class="qa-list">${qaHtml}</div>
      </div>
    `;

    document.getElementById("btn-play-iv").addEventListener("click", () => {
      const queue = [];
      u.interview.forEach((qa, idx) => {
        queue.push({ src: qa.teacherAudio, label: `Unit ${u.unitNumber} – Teacher Q${idx + 1}`, meta: { kind: "turn", role: "teacher", index: idx } });
        queue.push({ src: qa.studentAudio, label: `Unit ${u.unitNumber} – Student A${idx + 1}`, meta: { kind: "turn", role: "student", index: idx } });
      });
      playPlaylist(queue, 1.0);
    });

    document.getElementById("btn-stop-iv").addEventListener("click", stopAudio);

    document.getElementById("qa-list").addEventListener("click", (ev) => {
      const pbtn = ev.target.closest(".turn-play");
      if (pbtn) {
        const role = pbtn.dataset.role;
        const idx = Number(pbtn.dataset.idx);
        const qa = u.interview[idx];
        const src = role === "teacher" ? qa.teacherAudio : qa.studentAudio;
        const label = role === "teacher" ? `Unit ${u.unitNumber} – Teacher Q${idx + 1}` : `Unit ${u.unitNumber} – Student A${idx + 1}`;
        playTrack(src, label, { kind: "turn", role, index: idx }, 1.0);
        return;
      }
      const chip = ev.target.closest(".word-chip");
      if (chip) pronounceWord(chip.dataset.word);
    });
  }

  function renderContent() {
    if (state.subTab === "presentation") renderPresentation();
    else renderInterview();
  }

  function renderAll() {
    renderNavigation();
    renderSubTabs();
    renderContent();
    updatePlayer();
  }

  // ===== GLOBAL BINDINGS =====
  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("pop-close").addEventListener("click", closePopover);

    const mBtn = document.getElementById("mobile-picker-btn");
    if (mBtn) {
      mBtn.addEventListener("click", () => {
        state.mobileMenuOpen = !state.mobileMenuOpen;
        renderNavigation();
      });
    }

    const modal = document.getElementById("dict-modal");
    const modalSearch = document.getElementById("modal-search");
    document.getElementById("btn-dict-open").addEventListener("click", () => {
      modal.classList.add("open");
      modalSearch.value = "";
      renderModalList("");
      modalSearch.focus();
    });
    document.getElementById("modal-close").addEventListener("click", () => modal.classList.remove("open"));
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) modal.classList.remove("open");
    });
    modalSearch.addEventListener("input", () => renderModalList(modalSearch.value));
    document.getElementById("modal-list").addEventListener("click", (ev) => {
      const item = ev.target.closest(".dict-item");
      if (item) pronounceWord(item.dataset.word);
    });

    document.getElementById("p-play").addEventListener("click", () => {
      if (!audio.src) {
        const u = getUnit();
        playTrack(u.fullAudio, `Unit ${u.unitNumber} – Full Presentation`, { kind: "full" }, state.speechRate);
        return;
      }
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
    });
    document.getElementById("p-stop").addEventListener("click", stopAudio);
    document.getElementById("p-repeat").addEventListener("click", () => {
      state.repeatOne = !state.repeatOne;
      updatePlayer();
    });
    document.getElementById("p-progress").addEventListener("input", (ev) => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = (Number(ev.target.value) / 100) * audio.duration;
      }
    });
    document.getElementById("p-volume").addEventListener("input", (ev) => {
      audio.volume = Number(ev.target.value);
    });

    renderAll();
  });
})();
