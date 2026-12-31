(function () {
  "use strict";

  const MIZUHIKI_PATH_LENGTH = 1000;

  // 静止状態の鶴（index.html の .crane-float transform）とローカル中心
  const CRANE_REST = {
    tx: 420,
    ty: 92,
    scale: 0.92,
    localCx: 21,
    localCy: 9
  };
  const CRANE_END_X = CRANE_REST.tx + CRANE_REST.localCx * CRANE_REST.scale;
  const CRANE_END_Y = CRANE_REST.ty + CRANE_REST.localCy * CRANE_REST.scale;

  // 富士山を囲む楕円軌道（終点が CRANE_END に正確に一致するよう半径を補正）
  const ORBIT_BASE = {
    cx: 320,
    cy: 206,
    rx: 232,
    ry: 123
  };
  const normX = (CRANE_END_X - ORBIT_BASE.cx) / ORBIT_BASE.rx;
  const normY = (CRANE_END_Y - ORBIT_BASE.cy) / ORBIT_BASE.ry;
  const radiusFit = Math.hypot(normX, normY);
  const ORBIT = {
    cx: ORBIT_BASE.cx,
    cy: ORBIT_BASE.cy,
    rx: ORBIT_BASE.rx * radiusFit,
    ry: ORBIT_BASE.ry * radiusFit,
    startAngle: Math.atan2(normY, normX)
  };

  // アニメーション順序（単位: ms）
  // 1. 富士山 (0.8s) -> 2. 日の出 (0.9s) -> 3. 鶴＆金の水引 (2.2s)
  // -> 4. 2027フェードイン -> あけましておめでとう筆書き (1.8s) -> 落款押印 (0.3s)
  // -> 5. おみくじ札ボタンフェードイン (0.45s)
  const TIMELINE = {
    fuji: { start: 0, duration: 800 },
    sun: { start: 800, duration: 900 },
    halo: { start: 1020, duration: 680 },
    orbit: { start: 1700, duration: 2200 },
    craneFade: { start: 1700, duration: 240 },
    mizuhikiSub: { start: 1840, duration: 2060 },
    knot: { start: 3550, duration: 350 },
    year: { start: 3900, duration: 450 },
    greeting: { start: 4350, duration: 1800 },
    hanko: { start: 6150, duration: 300 },
    meta: { start: 6150, duration: 400 },
    omikuji: { start: 6400, duration: 450 },
    total: 6850
  };

  const body = document.body;
  const replayBtn = document.getElementById("btn-replay");
  const layerFuji = document.getElementById("layer-fuji");
  const sunCircle = document.querySelector(".sun-circle");
  const sunHalo = document.querySelector(".sun-halo");
  const mizuhikiMain = document.querySelector(".mizuhiki-main");
  const mizuhikiSub = document.querySelector(".mizuhiki-sub");
  const mizuhikiKnot = document.querySelector(".mizuhiki-knot");
  const layerCrane = document.getElementById("layer-crane");
  const craneFloat = document.querySelector(".crane-float");
  const yearDisplay = document.querySelector(".year-display");
  const greetingTitle = document.getElementById("greeting-title");
  const hankoSvg = document.querySelector(".hanko-svg");
  const greetingSub = document.querySelector(".greeting-sub");
  const greetingMeta = document.querySelector(".greeting-meta");
  const omikujiBtn = document.getElementById("btn-omikuji");

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let rafId = null;
  let runToken = 0;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function progress(elapsed, segment) {
    return clamp((elapsed - segment.start) / segment.duration, 0, 1);
  }

  function easeOutExpo(t) {
    return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeBrush(t) {
    // 書き始めを静かに入り、後半にかけてすっと抜ける筆運び
    return 0.35 * easeInOutCubic(t) + 0.65 * easeOutCubic(t);
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function setScaledTransform(el, cx, cy, translateY, scale) {
    if (!el) return;
    el.setAttribute(
      "transform",
      "translate(0 " +
        translateY.toFixed(2) +
        ") translate(" +
        cx +
        " " +
        cy +
        ") scale(" +
        scale.toFixed(4) +
        ") translate(" +
        -cx +
        " " +
        -cy +
        ")"
    );
  }

  function setCraneOrbitTransform(p) {
    if (!craneFloat) return;

    const eased = easeInOutCubic(p);
    const theta = ORBIT.startAngle + Math.PI * 2 * eased;
    const x = ORBIT.cx + ORBIT.rx * Math.cos(theta);
    const y = ORBIT.cy + ORBIT.ry * Math.sin(theta);

    // 進行方向ベクトルから向きとわずかな傾きを計算
    const vx = -ORBIT.rx * Math.sin(theta);
    const vy = ORBIT.ry * Math.cos(theta);
    const speedX = vx / ORBIT.rx;
    const settle = smoothstep(0.82, 1, p);

    // 折り返し付近で滑らかに左右反転し、終盤は正位置(1)に収める
    const turnFacing = Math.tanh(speedX * 6);
    const rawFacing = turnFacing + (1 - turnFacing) * settle;
    const facing = Math.abs(rawFacing) < 0.04 ? (rawFacing < 0 ? -0.04 : 0.04) : rawFacing;

    // 進行方向への控えめな傾き（手前・奥の奥行き感もわずかに付与）
    const rawTilt = clamp(Math.atan2(vy, Math.abs(vx)) * (180 / Math.PI) * 0.3, -13, 13);
    const tilt = rawTilt * (1 - settle);
    const depthScale = 1 + 0.08 * Math.sin(theta) * (1 - settle);
    const scale = CRANE_REST.scale * depthScale;

    craneFloat.setAttribute(
      "transform",
      "translate(" +
        x.toFixed(2) +
        " " +
        y.toFixed(2) +
        ") rotate(" +
        tilt.toFixed(2) +
        ") scale(" +
        (scale * facing).toFixed(4) +
        " " +
        scale.toFixed(4) +
        ") translate(" +
        -CRANE_REST.localCx +
        " " +
        -CRANE_REST.localCy +
        ")"
    );
  }

  function applyInitialState() {
    if (layerFuji) {
      layerFuji.style.opacity = "0";
      layerFuji.setAttribute("transform", "translate(0 44)");
    }

    if (sunCircle) {
      sunCircle.style.opacity = "0";
      setScaledTransform(sunCircle, 320, 176, 94, 0.56);
    }

    if (sunHalo) {
      sunHalo.style.opacity = "0";
      setScaledTransform(sunHalo, 320, 176, 20, 0.8);
    }

    if (mizuhikiMain) {
      mizuhikiMain.style.strokeDasharray = String(MIZUHIKI_PATH_LENGTH);
      mizuhikiMain.style.strokeDashoffset = String(MIZUHIKI_PATH_LENGTH);
    }

    if (mizuhikiSub) {
      mizuhikiSub.style.strokeDasharray = String(MIZUHIKI_PATH_LENGTH);
      mizuhikiSub.style.strokeDashoffset = String(MIZUHIKI_PATH_LENGTH);
    }

    if (mizuhikiKnot) {
      mizuhikiKnot.style.opacity = "0";
    }

    if (layerCrane) {
      layerCrane.style.opacity = "0";
    }
    setCraneOrbitTransform(0);

    if (yearDisplay) {
      yearDisplay.style.opacity = "0";
      yearDisplay.style.transform = "translateY(-10px)";
    }

    if (greetingTitle) {
      greetingTitle.style.opacity = "0";
      greetingTitle.style.clipPath = "inset(-18% 100% -18% 0%)";
    }

    if (hankoSvg) {
      hankoSvg.style.opacity = "0";
      hankoSvg.style.transform = "rotate(-14deg) scale(1.68)";
    }

    if (greetingSub) {
      greetingSub.style.opacity = "0";
      greetingSub.style.transform = "translateY(8px)";
    }

    if (greetingMeta) {
      greetingMeta.style.opacity = "0";
      greetingMeta.style.transform = "translateY(8px)";
    }

    if (omikujiBtn) {
      omikujiBtn.style.opacity = "0";
      omikujiBtn.style.transform = "translateY(8px)";
    }
  }

  function applyFinalState() {
    if (layerFuji) {
      layerFuji.style.opacity = "1";
      layerFuji.removeAttribute("transform");
    }

    if (sunCircle) {
      sunCircle.style.opacity = "1";
      sunCircle.removeAttribute("transform");
    }

    if (sunHalo) {
      sunHalo.style.opacity = "1";
      sunHalo.removeAttribute("transform");
    }

    if (mizuhikiMain) {
      mizuhikiMain.style.strokeDasharray = String(MIZUHIKI_PATH_LENGTH);
      mizuhikiMain.style.strokeDashoffset = "0";
    }

    if (mizuhikiSub) {
      mizuhikiSub.style.strokeDasharray = String(MIZUHIKI_PATH_LENGTH);
      mizuhikiSub.style.strokeDashoffset = "0";
    }

    if (mizuhikiKnot) {
      mizuhikiKnot.style.opacity = "1";
    }

    if (layerCrane) {
      layerCrane.style.opacity = "1";
    }

    if (craneFloat) {
      craneFloat.setAttribute(
        "transform",
        "translate(" + CRANE_REST.tx + ", " + CRANE_REST.ty + ") scale(" + CRANE_REST.scale + ")"
      );
    }

    if (yearDisplay) {
      yearDisplay.style.opacity = "1";
      yearDisplay.style.transform = "translateY(0)";
    }

    if (greetingTitle) {
      greetingTitle.style.opacity = "1";
      greetingTitle.style.clipPath = "none";
    }

    if (hankoSvg) {
      hankoSvg.style.opacity = "1";
      hankoSvg.style.transform = "rotate(-3deg) scale(1)";
    }

    if (greetingSub) {
      greetingSub.style.opacity = "1";
      greetingSub.style.transform = "translateY(0)";
    }

    if (greetingMeta) {
      greetingMeta.style.opacity = "1";
      greetingMeta.style.transform = "translateY(0)";
    }

    if (omikujiBtn) {
      omikujiBtn.style.opacity = "1";
      omikujiBtn.style.transform = "";
    }

    if (body) {
      body.classList.add("is-seq-done");
    }
  }

  function applyFrame(elapsed) {
    // 1. 富士山: 下からフェード＆せり上がり
    const fujiP = progress(elapsed, TIMELINE.fuji);
    if (layerFuji) {
      const eased = easeOutExpo(fujiP);
      layerFuji.style.opacity = eased.toFixed(4);
      layerFuji.setAttribute("transform", "translate(0 " + (44 * (1 - eased)).toFixed(2) + ")");
    }

    // 2. 日の出: 富士山背後から上昇＋拡大
    const sunP = progress(elapsed, TIMELINE.sun);
    if (sunCircle) {
      const eased = easeOutExpo(sunP);
      sunCircle.style.opacity = clamp(sunP / 0.25, 0, 1).toFixed(4);
      setScaledTransform(sunCircle, 320, 176, 94 * (1 - eased), 0.56 + 0.44 * eased);
    }

    const haloP = progress(elapsed, TIMELINE.halo);
    if (sunHalo) {
      const eased = easeOutCubic(haloP);
      sunHalo.style.opacity = eased.toFixed(4);
      setScaledTransform(sunHalo, 320, 176, 20 * (1 - eased), 0.8 + 0.2 * eased);
    }

    // 3. 鶴＆金の水引: 楕円周回と stroke-dashoffset 描画を同時進行
    const orbitP = progress(elapsed, TIMELINE.orbit);
    const craneFadeP = progress(elapsed, TIMELINE.craneFade);
    if (layerCrane) {
      layerCrane.style.opacity = easeOutCubic(craneFadeP).toFixed(4);
    }
    setCraneOrbitTransform(orbitP);

    if (mizuhikiMain) {
      const eased = easeInOutCubic(orbitP);
      mizuhikiMain.style.strokeDashoffset = (MIZUHIKI_PATH_LENGTH * (1 - eased)).toFixed(2);
    }

    const subP = progress(elapsed, TIMELINE.mizuhikiSub);
    if (mizuhikiSub) {
      const eased = easeInOutCubic(subP);
      mizuhikiSub.style.strokeDashoffset = (MIZUHIKI_PATH_LENGTH * (1 - eased)).toFixed(2);
    }

    const knotP = progress(elapsed, TIMELINE.knot);
    if (mizuhikiKnot) {
      mizuhikiKnot.style.opacity = easeOutCubic(knotP).toFixed(4);
    }

    // 4a. 「2027」フェードイン
    const yearP = progress(elapsed, TIMELINE.year);
    if (yearDisplay) {
      const eased = easeOutExpo(yearP);
      yearDisplay.style.opacity = eased.toFixed(4);
      yearDisplay.style.transform = "translateY(" + (-10 * (1 - eased)).toFixed(2) + "px)";
    }

    // 4b. 「あけましておめでとう」左から筆で書くように表示
    const greetP = progress(elapsed, TIMELINE.greeting);
    if (greetingTitle) {
      const eased = easeBrush(greetP);
      const hiddenRight = (1 - eased) * 100;
      greetingTitle.style.opacity = clamp(greetP / 0.08, 0, 1).toFixed(4);
      greetingTitle.style.clipPath = "inset(-18% " + hiddenRight.toFixed(2) + "% -18% 0%)";
    }

    // 4c. 落款をポンッと押印風表示
    const hankoP = progress(elapsed, TIMELINE.hanko);
    if (hankoSvg) {
      if (hankoP <= 0) {
        hankoSvg.style.opacity = "0";
        hankoSvg.style.transform = "rotate(-14deg) scale(1.68)";
      } else if (hankoP < 0.62) {
        const t = easeOutCubic(hankoP / 0.62);
        const scale = 1.68 + (0.9 - 1.68) * t;
        const rot = -14 + (-2 - -14) * t;
        hankoSvg.style.opacity = clamp(hankoP / 0.3, 0, 1).toFixed(4);
        hankoSvg.style.transform = "rotate(" + rot.toFixed(2) + "deg) scale(" + scale.toFixed(4) + ")";
      } else {
        const t = easeOutCubic((hankoP - 0.62) / 0.38);
        const scale = 0.9 + (1 - 0.9) * t;
        const rot = -2 + (-3 - -2) * t;
        hankoSvg.style.opacity = "1";
        hankoSvg.style.transform = "rotate(" + rot.toFixed(2) + "deg) scale(" + scale.toFixed(4) + ")";
      }
    }

    // サブテキスト・干支表記を静かに表示
    const metaP = progress(elapsed, TIMELINE.meta);
    const metaEased = easeOutCubic(metaP);
    if (greetingSub) {
      greetingSub.style.opacity = metaEased.toFixed(4);
      greetingSub.style.transform = "translateY(" + (8 * (1 - metaEased)).toFixed(2) + "px)";
    }
    if (greetingMeta) {
      greetingMeta.style.opacity = metaEased.toFixed(4);
      greetingMeta.style.transform = "translateY(" + (8 * (1 - metaEased)).toFixed(2) + "px)";
    }

    // おみくじ札ボタンを最後に静かにフェードイン
    const omikujiP = progress(elapsed, TIMELINE.omikuji);
    if (omikujiBtn) {
      const omikujiEased = easeOutCubic(omikujiP);
      omikujiBtn.style.opacity = omikujiEased.toFixed(4);
      if (omikujiP >= 1) {
        omikujiBtn.style.transform = "";
      } else {
        omikujiBtn.style.transform = "translateY(" + (8 * (1 - omikujiEased)).toFixed(2) + "px)";
      }
    }
  }

  function cancelSequence() {
    runToken += 1;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (body) {
      body.classList.remove("is-seq-done");
    }
  }

  function startSequence() {
    cancelSequence();

    if (prefersReducedMotion()) {
      applyFinalState();
      return;
    }

    const currentRun = runToken;
    applyInitialState();

    let startTime = null;

    function tick(now) {
      if (currentRun !== runToken) {
        return;
      }

      if (startTime === null) {
        startTime = now;
      }

      const elapsed = now - startTime;
      applyFrame(elapsed);

      if (elapsed < TIMELINE.total) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        applyFinalState();
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  if (replayBtn) {
    replayBtn.addEventListener("click", startSequence);
  }

  if (reducedMotionQuery) {
    const onMotionPreferenceChange = function (event) {
      if (event.matches) {
        cancelSequence();
        applyFinalState();
      }
    };
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", onMotionPreferenceChange);
    } else if (typeof reducedMotionQuery.addListener === "function") {
      reducedMotionQuery.addListener(onMotionPreferenceChange);
    }
  }

  startSequence();
})();

(function () {
  "use strict";

  const STORAGE_KEY = "newyear2027_omikuji_last";
  const SHAKE_DURATION_MS = 600;
  const TOAST_DURATION_MS = 2200;

  const omikujiData = window.OMIKUJI_DATA;

  const omikujiBtn = document.getElementById("btn-omikuji");
  const modal = document.getElementById("omikuji-modal");
  const closeBtn = document.getElementById("btn-modal-close");
  const doneBtn = document.getElementById("btn-omikuji-done");
  const retryBtn = document.getElementById("btn-omikuji-retry");
  const shareBtn = document.getElementById("btn-omikuji-share");
  const copyBtn = document.getElementById("btn-omikuji-copy");

  const shakingEl = document.getElementById("omikuji-shaking");
  const resultEl = document.getElementById("omikuji-result");
  const savedNoteEl = document.getElementById("omikuji-saved-note");
  const toastEl = document.getElementById("omikuji-toast");

  const rankEl = document.getElementById("omikuji-heading");
  const sealEl = modal ? modal.querySelector(".omikuji-seal") : null;
  const messageEl = document.getElementById("omikuji-message");
  const wishEl = document.getElementById("omikuji-wish");
  const mainColorSwatchEl = document.getElementById("omikuji-color-main-swatch");
  const mainColorNameEl = document.getElementById("omikuji-color-main-name");
  const mainColorHexEl = document.getElementById("omikuji-color-main-hex");
  const accentColorSwatchEl = document.getElementById("omikuji-color-accent-swatch");
  const accentColorNameEl = document.getElementById("omikuji-color-accent-name");
  const accentColorHexEl = document.getElementById("omikuji-color-accent-hex");
  const actionEl = document.getElementById("omikuji-action");

  if (!omikujiData || !omikujiBtn || !modal || !closeBtn || !doneBtn || !retryBtn || !copyBtn) {
    return;
  }

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let drawTimerId = null;
  let toastTimerId = null;
  let currentResult = null;
  let isDrawing = false;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function saveLastFortune(result) {
    try {
      const payload = JSON.stringify({
        rank: result.rank,
        seal: result.seal,
        message: result.message,
        wish: result.wish,
        mainColor: result.mainColor,
        accentColor: result.accentColor,
        action: result.action,
        savedAt: new Date().toISOString()
      });
      window.localStorage.setItem(STORAGE_KEY, payload);
    } catch (_) {
      // プライベートモードや容量超過などで保存できない場合は静かにスキップ
    }
  }

  function loadLastFortune() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw);
      return omikujiData.isValidResult(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function drawNextFortune() {
    let next = omikujiData.drawFortune();
    let guard = 0;
    while (
      currentResult &&
      next.message === currentResult.message &&
      next.mainColor.hex === currentResult.mainColor.hex &&
      next.accentColor.hex === currentResult.accentColor.hex &&
      guard < 5
    ) {
      next = omikujiData.drawFortune();
      guard += 1;
    }
    return next;
  }

  function setActionButtonsDisabled(disabled) {
    retryBtn.disabled = disabled;
    if (shareBtn) shareBtn.disabled = disabled;
    copyBtn.disabled = disabled;
  }

  function cancelDrawTimer() {
    if (drawTimerId !== null) {
      window.clearTimeout(drawTimerId);
      drawTimerId = null;
    }
    isDrawing = false;
    setActionButtonsDisabled(false);
    if (shakingEl) {
      shakingEl.classList.remove("is-shaking");
    }
  }

  function renderFortune(fortune, isRestored) {
    currentResult = fortune;

    if (rankEl) rankEl.textContent = fortune.rank;
    if (sealEl) sealEl.textContent = fortune.seal;
    if (messageEl) messageEl.textContent = fortune.message;
    if (wishEl) wishEl.textContent = fortune.wish;
    if (mainColorSwatchEl) mainColorSwatchEl.style.backgroundColor = fortune.mainColor.hex;
    if (mainColorNameEl) mainColorNameEl.textContent = fortune.mainColor.name;
    if (mainColorHexEl) mainColorHexEl.textContent = fortune.mainColor.hex;
    if (accentColorSwatchEl) accentColorSwatchEl.style.backgroundColor = fortune.accentColor.hex;
    if (accentColorNameEl) accentColorNameEl.textContent = fortune.accentColor.name;
    if (accentColorHexEl) accentColorHexEl.textContent = fortune.accentColor.hex;
    if (actionEl) actionEl.textContent = fortune.action;
    if (savedNoteEl) savedNoteEl.hidden = !isRestored;

    if (shakingEl) {
      shakingEl.hidden = true;
      shakingEl.classList.remove("is-shaking");
    }

    if (resultEl) {
      resultEl.hidden = false;
      resultEl.classList.remove("is-revealed");
      void resultEl.offsetWidth;
      resultEl.classList.add("is-revealed");
    }
  }

  function drawWithShake() {
    cancelDrawTimer();
    const nextFortune = drawNextFortune();

    if (prefersReducedMotion()) {
      renderFortune(nextFortune, false);
      saveLastFortune(nextFortune);
      return;
    }

    isDrawing = true;
    setActionButtonsDisabled(true);

    if (resultEl) {
      resultEl.hidden = true;
      resultEl.classList.remove("is-revealed");
    }
    if (savedNoteEl) {
      savedNoteEl.hidden = true;
    }
    if (shakingEl) {
      shakingEl.hidden = false;
      shakingEl.classList.remove("is-shaking");
      void shakingEl.offsetWidth;
      shakingEl.classList.add("is-shaking");
    }

    drawTimerId = window.setTimeout(function () {
      drawTimerId = null;
      isDrawing = false;
      setActionButtonsDisabled(false);
      renderFortune(nextFortune, false);
      saveLastFortune(nextFortune);
    }, SHAKE_DURATION_MS);
  }

  function showToast(message) {
    if (!toastEl) return;

    if (toastTimerId !== null) {
      window.clearTimeout(toastTimerId);
      toastTimerId = null;
    }

    toastEl.textContent = message;
    toastEl.hidden = false;
    toastEl.style.animation = "none";
    void toastEl.offsetWidth;
    toastEl.style.animation = "";

    toastTimerId = window.setTimeout(function () {
      toastTimerId = null;
      toastEl.hidden = true;
    }, TOAST_DURATION_MS);
  }

  function buildCopyText(f) {
    return [
      "【2027年 おみくじ】" + f.rank,
      "一言：" + f.message,
      "願望：" + f.wish,
      "ラッキー色：メイン " +
        f.mainColor.name +
        "（" +
        f.mainColor.hex +
        "）／差し色 " +
        f.accentColor.name +
        "（" +
        f.accentColor.hex +
        "）",
      "開運行動：" + f.action
    ].join("\n");
  }

  function fallbackCopyText(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);

    try {
      textarea.focus();
      textarea.select();
      if (typeof textarea.setSelectionRange === "function") {
        textarea.setSelectionRange(0, textarea.value.length);
      }
      return Boolean(document.execCommand && document.execCommand("copy"));
    } catch (_) {
      return false;
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
    }
  }

  function copyCurrentFortune() {
    if (isDrawing || !currentResult) {
      return;
    }

    const text = buildCopyText(currentResult);

    function finishCopy(ok) {
      showToast(ok ? "結果をコピーしました" : "コピーできませんでした");
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function" && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        function () {
          finishCopy(true);
        },
        function () {
          finishCopy(fallbackCopyText(text));
        }
      );
      return;
    }

    finishCopy(fallbackCopyText(text));
  }

  function shareCurrentFortune() {
    if (isDrawing || !currentResult || !shareBtn || !window.STORY_SHARE) {
      return;
    }

    shareBtn.disabled = true;
    window.STORY_SHARE.shareOrDownload(currentResult).then(
      function (res) {
        if (res && res.method === "download") {
          showToast("画像を保存しました（" + res.filename + "）");
        }
      },
      function () {
        showToast("画像を生成できませんでした");
      }
    ).then(function () {
      if (!isDrawing) {
        shareBtn.disabled = false;
      }
    });
  }

  function getFocusableElements() {
    return Array.prototype.slice.call(
      modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
  }

  function openModal() {
    const savedFortune = loadLastFortune();
    modal.hidden = false;

    if (savedFortune) {
      cancelDrawTimer();
      renderFortune(savedFortune, true);
    } else {
      drawWithShake();
    }

    closeBtn.focus();
  }

  function closeModal() {
    cancelDrawTimer();
    modal.hidden = true;
    omikujiBtn.focus();
  }

  omikujiBtn.addEventListener("click", openModal);
  retryBtn.addEventListener("click", drawWithShake);
  if (shareBtn) {
    shareBtn.addEventListener("click", shareCurrentFortune);
  }
  copyBtn.addEventListener("click", copyCurrentFortune);
  closeBtn.addEventListener("click", closeModal);
  doneBtn.addEventListener("click", closeModal);

  modal.addEventListener("click", function (event) {
    if (event.target === modal) {
      closeModal();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (modal.hidden) return;

    if (event.key === "Escape") {
      closeModal();
      return;
    }

    if (event.key === "Tab") {
      const focusables = getFocusableElements();
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
})();
