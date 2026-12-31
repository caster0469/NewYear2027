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
    total: 6550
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

  // 大吉〜末吉の5種（一言・願望・ラッキー色・開運行動）
  const FORTUNES = [
    {
      rank: "大吉",
      seal: "大",
      message: "朝日に照らされる富士のように、見通しの良い一年。新しい挑戦が穏やかに実を結びます。",
      wish: "思いがけぬ良縁とともに叶う",
      color: "朱色",
      colorHex: "#D93322",
      action: "朝の光の中で一日の抱負を一つ書く"
    },
    {
      rank: "中吉",
      seal: "中",
      message: "水引が結ぶように、人とのつながりが幸運を運ぶ年。丁寧な言葉と所作が鍵になります。",
      wish: "焦らず進めば春以降に整う",
      color: "金色",
      colorHex: "#BFA05E",
      action: "大切な人へ短い感謝の便りを送る"
    },
    {
      rank: "小吉",
      seal: "小",
      message: "静かな湖面に映る山影のごとく、足元を整えることで確かな前進が生まれます。",
      wish: "小さな願いから一つずつ叶う",
      color: "生成り",
      colorHex: "#EAE5D8",
      action: "身の回りの机や棚を五分だけ整える"
    },
    {
      rank: "吉",
      seal: "吉",
      message: "穏やかな追い風が吹く一年。自分のペースを大切にすると心地よい調和が訪れます。",
      wish: "素直な気持ちで向き合えば道開く",
      color: "墨色",
      colorHex: "#1C1C19",
      action: "温かいお茶を淹れて静かに深呼吸する"
    },
    {
      rank: "末吉",
      seal: "末",
      message: "今は種を蒔き、根を育てる時。年の後半に向けて景色が澄み渡っていきます。",
      wish: "時を待てば良い知らせが届く",
      color: "若草色",
      colorHex: "#8B9E6B",
      action: "今年学びたいことを三つだけ書き留める"
    }
  ];

  const omikujiBtn = document.getElementById("btn-omikuji");
  const modal = document.getElementById("omikuji-modal");
  const closeBtn = document.getElementById("btn-modal-close");
  const doneBtn = document.getElementById("btn-omikuji-done");
  const retryBtn = document.getElementById("btn-omikuji-retry");
  const copyBtn = document.getElementById("btn-omikuji-copy");

  const shakingEl = document.getElementById("omikuji-shaking");
  const resultEl = document.getElementById("omikuji-result");
  const savedNoteEl = document.getElementById("omikuji-saved-note");
  const toastEl = document.getElementById("omikuji-toast");

  const rankEl = document.getElementById("omikuji-heading");
  const sealEl = modal ? modal.querySelector(".omikuji-seal") : null;
  const messageEl = document.getElementById("omikuji-message");
  const wishEl = document.getElementById("omikuji-wish");
  const colorEl = document.getElementById("omikuji-color");
  const colorSwatchEl = document.getElementById("omikuji-color-swatch");
  const actionEl = document.getElementById("omikuji-action");

  if (!omikujiBtn || !modal || !closeBtn || !doneBtn || !retryBtn || !copyBtn) {
    return;
  }

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let drawTimerId = null;
  let toastTimerId = null;
  let currentIndex = -1;
  let isDrawing = false;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function saveLastFortune(index) {
    try {
      const payload = JSON.stringify({
        index: index,
        rank: FORTUNES[index].rank,
        savedAt: new Date().toISOString()
      });
      window.localStorage.setItem(STORAGE_KEY, payload);
    } catch (_) {
      // プライベートモードや容量超過などで保存できない場合は静かにスキップ
    }
  }

  function loadLastFortuneIndex() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return -1;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return -1;

      if (
        Number.isInteger(parsed.index) &&
        parsed.index >= 0 &&
        parsed.index < FORTUNES.length &&
        FORTUNES[parsed.index].rank === parsed.rank
      ) {
        return parsed.index;
      }

      const byRank = FORTUNES.findIndex(function (item) {
        return item.rank === parsed.rank;
      });
      return byRank;
    } catch (_) {
      return -1;
    }
  }

  function pickNextIndex() {
    let index = Math.floor(Math.random() * FORTUNES.length);
    if (FORTUNES.length > 1 && index === currentIndex) {
      index = (index + 1) % FORTUNES.length;
    }
    return index;
  }

  function setActionButtonsDisabled(disabled) {
    retryBtn.disabled = disabled;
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

  function renderFortune(index, isRestored) {
    const fortune = FORTUNES[index];
    currentIndex = index;

    if (rankEl) rankEl.textContent = fortune.rank;
    if (sealEl) sealEl.textContent = fortune.seal;
    if (messageEl) messageEl.textContent = fortune.message;
    if (wishEl) wishEl.textContent = fortune.wish;
    if (colorEl) colorEl.textContent = fortune.color;
    if (colorSwatchEl) colorSwatchEl.style.backgroundColor = fortune.colorHex;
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
    const nextIndex = pickNextIndex();

    if (prefersReducedMotion()) {
      renderFortune(nextIndex, false);
      saveLastFortune(nextIndex);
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
      renderFortune(nextIndex, false);
      saveLastFortune(nextIndex);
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

  function buildCopyText(index) {
    const f = FORTUNES[index];
    return [
      "【2027年 おみくじ】" + f.rank,
      "一言：" + f.message,
      "願望：" + f.wish,
      "ラッキー色：" + f.color,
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
    if (isDrawing || currentIndex < 0 || currentIndex >= FORTUNES.length) {
      return;
    }

    const text = buildCopyText(currentIndex);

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

  function getFocusableElements() {
    return Array.prototype.slice.call(
      modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
  }

  function openModal() {
    const savedIndex = loadLastFortuneIndex();
    modal.hidden = false;

    if (savedIndex >= 0) {
      cancelDrawTimer();
      renderFortune(savedIndex, true);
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
