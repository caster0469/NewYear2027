(function (root) {
  "use strict";

  const CANVAS_WIDTH = 1080;
  const CANVAS_HEIGHT = 1920;
  const FILENAME = "omikuji-2027.png";
  const DEFAULT_SITE_URL = "github.com/caster0469/NewYear2027";
  const FONT_WAIT_TIMEOUT_MS = 450;

  const COLORS = {
    bg: "#F7F6F2",
    ink: "#1C1C19",
    inkSoft: "#2A2925",
    inkMuted: "#5C5A54",
    inkSubtle: "#85827A",
    vermilion: "#D93322",
    gold: "#BFA05E",
    goldSoft: "rgba(191, 160, 94, 0.30)",
    goldFrameOuter: "rgba(191, 160, 94, 0.78)",
    goldFrameInner: "rgba(191, 160, 94, 0.34)",
    snowMain: "#F7F6F2",
    snowShade: "#EDEBE3"
  };

  const FONTS = {
    display: '"Jost", "Helvetica Neue", "Avenir Next", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", sans-serif',
    serif: '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif',
    brush: '"Yuji Syuku", "Shippori Mincho", "Klee One", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
  };

  const NO_START_CHARS = new Set([
    "、", "。", "，", "．", "・", "：", "；", "！", "？",
    "）", "」", "』", "】", "〉", "》", "〕", "］", "｝",
    "ー", "…", "‥", "ぁ", "ぃ", "ぅ", "ぇ", "ぉ", "っ", "ゃ", "ゅ", "ょ",
    "ァ", "ィ", "ゥ", "ェ", "ォ", "ッ", "ャ", "ュ", "ョ"
  ]);

  let fontsWarmPromise = null;

  function safeString(value, fallback) {
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : (fallback || "");
  }

  function safeHex(value, fallback) {
    return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value.trim()) ? value.trim().toUpperCase() : fallback;
  }

  function getSiteUrl() {
    try {
      if (typeof window === "undefined" || !window.location) {
        return DEFAULT_SITE_URL;
      }
      const loc = window.location;
      if (loc.protocol === "file:" || !loc.host) {
        return DEFAULT_SITE_URL;
      }
      const cleanPath = (loc.pathname || "/")
        .replace(/\/index\.html$/i, "")
        .replace(/\/+$/, "");
      return loc.host + cleanPath;
    } catch (_) {
      return DEFAULT_SITE_URL;
    }
  }

  function measureTrackedWidth(ctx, text, tracking) {
    if (!text) return 0;
    const chars = Array.from(text);
    let total = 0;
    for (let i = 0; i < chars.length; i += 1) {
      total += ctx.measureText(chars[i]).width;
      if (i < chars.length - 1) {
        total += tracking;
      }
    }
    return total;
  }

  function drawTrackedText(ctx, text, cx, y, tracking, maxWidth, shadowOffset) {
    if (!text) return;
    const chars = Array.from(text);
    let effectiveTracking = chars.length > 1 ? tracking : 0;
    let totalWidth = measureTrackedWidth(ctx, text, effectiveTracking);

    if (typeof maxWidth === "number" && maxWidth > 0 && totalWidth > maxWidth) {
      let glyphWidth = 0;
      for (let i = 0; i < chars.length; i += 1) {
        glyphWidth += ctx.measureText(chars[i]).width;
      }
      if (chars.length > 1 && glyphWidth < maxWidth) {
        effectiveTracking = Math.max(0, (maxWidth - glyphWidth) / (chars.length - 1));
        totalWidth = measureTrackedWidth(ctx, text, effectiveTracking);
      } else {
        effectiveTracking = 0;
        totalWidth = glyphWidth;
        const scale = Math.min(1, maxWidth / Math.max(glyphWidth, 1));
        ctx.save();
        ctx.translate(cx, y);
        ctx.scale(scale, 1);
        ctx.textAlign = "center";
        if (shadowOffset) {
          const prevFill = ctx.fillStyle;
          ctx.fillStyle = shadowOffset.color;
          ctx.fillText(text, shadowOffset.x, shadowOffset.y);
          ctx.fillStyle = prevFill;
        }
        ctx.fillText(text, 0, 0);
        ctx.restore();
        return;
      }
    }

    const prevAlign = ctx.textAlign;
    ctx.textAlign = "left";
    const startX = cx - totalWidth / 2;

    if (shadowOffset) {
      const prevFill = ctx.fillStyle;
      ctx.fillStyle = shadowOffset.color;
      let sx = startX;
      for (let i = 0; i < chars.length; i += 1) {
        ctx.fillText(chars[i], sx + shadowOffset.x, y + shadowOffset.y);
        sx += ctx.measureText(chars[i]).width + effectiveTracking;
      }
      ctx.fillStyle = prevFill;
    }

    let x = startX;
    for (let i = 0; i < chars.length; i += 1) {
      ctx.fillText(chars[i], x, y);
      x += ctx.measureText(chars[i]).width + effectiveTracking;
    }
    ctx.textAlign = prevAlign;
  }

  function wrapParagraphByChars(ctx, text, maxWidth) {
    const chars = Array.from(text);
    const lines = [];
    let current = "";

    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const candidate = current + ch;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        if (NO_START_CHARS.has(ch) && current.length > 1) {
          const curChars = Array.from(current);
          const carry = curChars.pop();
          const movedLine = carry + ch;
          if (ctx.measureText(movedLine).width <= maxWidth) {
            lines.push(curChars.join(""));
            current = movedLine;
            continue;
          }
        }
        lines.push(current);
        current = ch;
      } else {
        current = candidate;
      }
    }

    if (current) {
      lines.push(current);
    }
    return lines;
  }

  function wrapText(ctx, text, maxWidth) {
    const raw = String(text || "").replace(/\r\n/g, "\n");
    if (!raw) return [];

    const paragraphs = raw.split("\n");
    const lines = [];

    for (let p = 0; p < paragraphs.length; p += 1) {
      const para = paragraphs[p];
      if (!para) continue;

      // 句読点（。、）で自然に区切って各節が1行に収まる場合は、意味の切れ目で折り返す
      const clauses = para.match(/[^。、]+[。、]?/g);
      if (
        clauses &&
        clauses.length >= 2 &&
        clauses.length <= 4 &&
        clauses.every(function (c) {
          return ctx.measureText(c).width <= maxWidth;
        })
      ) {
        for (let c = 0; c < clauses.length; c += 1) {
          lines.push(clauses[c]);
        }
        continue;
      }

      const wrapped = wrapParagraphByChars(ctx, para, maxWidth);
      for (let w = 0; w < wrapped.length; w += 1) {
        lines.push(wrapped[w]);
      }
    }

    return lines;
  }

  function roundedRectPath(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawPolygon(ctx, points, fillStyle) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  function drawBackgroundAndFrame(ctx) {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 和紙を思わせるごく繊細な放射グラデーション
    const glow = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      780,
      40,
      CANVAS_WIDTH / 2,
      780,
      940
    );
    glow.addColorStop(0, "rgba(255, 255, 252, 0.72)");
    glow.addColorStop(1, "rgba(247, 246, 242, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 極細二重金フレーム
    ctx.save();
    ctx.strokeStyle = COLORS.goldFrameOuter;
    ctx.lineWidth = 2;
    ctx.strokeRect(56, 56, CANVAS_WIDTH - 112, CANVAS_HEIGHT - 112);

    ctx.strokeStyle = COLORS.goldFrameInner;
    ctx.lineWidth = 1;
    ctx.strokeRect(74, 74, CANVAS_WIDTH - 148, CANVAS_HEIGHT - 148);
    ctx.restore();
  }

  function drawHeader(ctx, cx) {
    ctx.save();
    ctx.textBaseline = "middle";

    ctx.font = "300 20px " + FONTS.display;
    ctx.fillStyle = COLORS.gold;
    drawTrackedText(ctx, "NEW YEAR 2027 · 丁未", cx, 194, 5, 760);

    ctx.font = "500 50px " + FONTS.serif;
    ctx.fillStyle = COLORS.ink;
    drawTrackedText(ctx, "2027 おみくじ", cx, 260, 12, 800);

    ctx.strokeStyle = "rgba(191, 160, 94, 0.62)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 72, 306);
    ctx.lineTo(cx + 72, 306);
    ctx.stroke();
    ctx.restore();
  }

  function drawFujiAndSun(ctx, cx) {
    // index.html の #hero-svg と同一比率の幾何学富士山＋朱色日の出
    const scale = 1.42;
    const originX = cx - 320 * scale;
    const originY = 498 - 176 * scale;

    ctx.save();
    ctx.translate(originX, originY);
    ctx.scale(scale, scale);

    // 朱色日の出＋淡いハロー
    ctx.beginPath();
    ctx.arc(320, 176, 88, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.vermilion;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(320, 176, 99, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(217, 51, 34, 0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // 幾何学的な富士山（主墨＋右面陰影）
    drawPolygon(ctx, [[304, 174], [336, 174], [516, 320], [124, 320]], COLORS.ink);
    drawPolygon(ctx, [[320, 174], [336, 174], [516, 320], [326, 320]], COLORS.inkSoft);

    // 裾野の繊細な水平線
    ctx.beginPath();
    ctx.moveTo(92, 320);
    ctx.lineTo(548, 320);
    ctx.strokeStyle = "rgba(28, 28, 25, 0.22)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // 白雪冠（主白＋右面微陰影）
    drawPolygon(
      ctx,
      [[304, 174], [336, 174], [388, 216], [364, 225], [344, 212], [320, 231], [296, 212], [276, 226], [252, 216]],
      COLORS.snowMain
    );
    drawPolygon(
      ctx,
      [[320, 174], [336, 174], [388, 216], [364, 225], [344, 212], [320, 231]],
      COLORS.snowShade
    );

    // さりげない金の水引ライン
    ctx.beginPath();
    ctx.moveTo(76, 304);
    ctx.bezierCurveTo(156, 360, 484, 360, 564, 304);
    ctx.strokeStyle = "rgba(191, 160, 94, 0.56)";
    ctx.lineWidth = 1.25;
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(320, 346, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.gold;
    ctx.fill();

    ctx.restore();
  }

  function drawDivider(ctx, cx, y, halfWidth, withDiamond) {
    ctx.save();
    ctx.strokeStyle = "rgba(191, 160, 94, 0.45)";
    ctx.lineWidth = 1.2;

    if (withDiamond) {
      ctx.beginPath();
      ctx.moveTo(cx - halfWidth, y);
      ctx.lineTo(cx - 16, y);
      ctx.moveTo(cx + 16, y);
      ctx.lineTo(cx + halfWidth, y);
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - halfWidth, y);
      ctx.lineTo(cx + halfWidth, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRank(ctx, cx, rank) {
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.font = "400 172px " + FONTS.brush;
    ctx.fillStyle = COLORS.ink;
    drawTrackedText(ctx, rank, cx, 878, 34, 780, {
      x: 7,
      y: 6,
      color: COLORS.goldSoft
    });
    ctx.restore();
  }

  function drawMessage(ctx, cx, message) {
    const maxWidth = 760;
    const zoneCenterY = 1152;
    let fontSize = 38;
    let lineHeight = 68;
    let lines = [];

    // 行数が多くなった場合でも枠外へはみ出さないよう段階的に縮小
    while (fontSize >= 26) {
      ctx.save();
      ctx.font = "400 " + fontSize + "px " + FONTS.serif;
      lines = wrapText(ctx, message, maxWidth);
      ctx.restore();

      lineHeight = Math.round(fontSize * 1.78);
      if (lines.length * lineHeight <= 246 || fontSize === 26) {
        break;
      }
      fontSize -= 2;
    }

    if (lines.length > 5) {
      lines = lines.slice(0, 5);
      const last = lines[4];
      lines[4] = Array.from(last).slice(0, -1).join("") + "…";
    }

    ctx.save();
    ctx.font = "400 " + fontSize + "px " + FONTS.serif;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const totalHeight = (lines.length - 1) * lineHeight;
    const startY = zoneCenterY - totalHeight / 2;

    for (let i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], cx, startY + i * lineHeight, maxWidth);
    }
    ctx.restore();
  }

  function drawColorSwatch(ctx, x, cy, roleLabel, color) {
    const name = safeString(color && color.name, "—");
    const hex = safeHex(color && color.hex, "#BFA05E");

    ctx.save();

    // 外側の繊細な金リング
    ctx.beginPath();
    ctx.arc(x, cy, 52, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(191, 160, 94, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // カラー丸スウォッチ
    ctx.beginPath();
    ctx.arc(x, cy, 42, 0, Math.PI * 2);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.strokeStyle = "rgba(28, 28, 25, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textBaseline = "middle";
    ctx.font = "400 18px " + FONTS.serif;
    ctx.fillStyle = COLORS.inkSubtle;
    drawTrackedText(ctx, roleLabel, x, cy + 78, 4, 240);

    ctx.font = "500 32px " + FONTS.serif;
    ctx.fillStyle = COLORS.ink;
    drawTrackedText(ctx, name, x, cy + 122, 3, 280);

    ctx.font = "300 18px " + FONTS.display;
    ctx.fillStyle = COLORS.inkSubtle;
    drawTrackedText(ctx, hex, x, cy + 158, 2.2, 240);

    ctx.restore();
  }

  function drawLuckyColors(ctx, cx, mainColor, accentColor) {
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.font = "400 22px " + FONTS.serif;
    ctx.fillStyle = COLORS.gold;
    drawTrackedText(ctx, "ラッキーカラー", cx, 1362, 8, 560);
    ctx.restore();

    drawColorSwatch(ctx, cx - 185, 1448, "メイン", mainColor);
    drawColorSwatch(ctx, cx + 185, 1448, "差し色", accentColor);
  }

  function drawHankoAndUrl(ctx, cx, sealChar, siteUrl) {
    // 小さな朱色落款
    ctx.save();
    ctx.translate(cx, 1696);
    ctx.rotate((-3 * Math.PI) / 180);

    const size = 54;
    const half = size / 2;
    roundedRectPath(ctx, -half, -half, size, size, 6);
    ctx.fillStyle = COLORS.vermilion;
    ctx.fill();

    roundedRectPath(ctx, -half + 4.5, -half + 4.5, size - 9, size - 9, 3);
    ctx.strokeStyle = "rgba(247, 246, 242, 0.72)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = "400 31px " + FONTS.brush;
    ctx.fillStyle = COLORS.bg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sealChar, 0, 1);
    ctx.restore();

    // サイトURL
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.font = "300 20px " + FONTS.display;
    ctx.fillStyle = COLORS.inkSubtle;
    drawTrackedText(ctx, siteUrl, cx, 1766, 2.2, 820);
    ctx.restore();
  }

  function drawStoryCard(canvas, result, options) {
    if (!canvas || typeof canvas.getContext !== "function") {
      throw new Error("Canvas is not available.");
    }

    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas context is not available.");
    }

    const data = result || {};
    const rank = safeString(data.rank, "大吉");
    const sealChar = Array.from(safeString(data.seal, "賀"))[0] || "賀";
    const message = safeString(data.message, "");
    const siteUrl = safeString(options && options.siteUrl, getSiteUrl());
    const cx = CANVAS_WIDTH / 2;

    drawBackgroundAndFrame(ctx);
    drawHeader(ctx, cx);
    drawFujiAndSun(ctx, cx);
    drawRank(ctx, cx, rank);
    drawDivider(ctx, cx, 1004, 300, true);
    drawMessage(ctx, cx, message);
    drawDivider(ctx, cx, 1300, 190, false);
    drawLuckyColors(ctx, cx, data.mainColor, data.accentColor);
    drawHankoAndUrl(ctx, cx, sealChar, siteUrl);

    return canvas;
  }

  function warmFonts() {
    if (fontsWarmPromise) return fontsWarmPromise;
    if (typeof document === "undefined" || !document.fonts || !document.fonts.ready) {
      fontsWarmPromise = Promise.resolve();
      return fontsWarmPromise;
    }

    const loads = [];
    if (typeof document.fonts.load === "function") {
      loads.push(document.fonts.load('300 20px "Jost"').catch(function () {}));
      loads.push(document.fonts.load('500 50px "Shippori Mincho"').catch(function () {}));
      loads.push(document.fonts.load('400 172px "Yuji Syuku"').catch(function () {}));
    }
    loads.push(document.fonts.ready.catch(function () {}));

    fontsWarmPromise = Promise.all(loads);
    return fontsWarmPromise;
  }

  function waitFontsBriefly() {
    return new Promise(function (resolve) {
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, FONT_WAIT_TIMEOUT_MS);

      warmFonts().then(function () {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      });
    });
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob(function (blob) {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Failed to generate PNG blob."));
          }
        }, "image/png");
        return;
      }

      try {
        const dataUrl = canvas.toDataURL("image/png");
        const parts = dataUrl.split(",");
        const binary = atob(parts[1]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        resolve(new Blob([bytes], { type: "image/png" }));
      } catch (err) {
        reject(err);
      }
    });
  }

  function generateStoryBlob(result, options) {
    return waitFontsBriefly().then(function () {
      const canvas = document.createElement("canvas");
      drawStoryCard(canvas, result, options);
      return canvasToBlob(canvas);
    });
  }

  function canShareFiles(file) {
    if (
      !file ||
      typeof navigator === "undefined" ||
      typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function"
    ) {
      return false;
    }

    try {
      return Boolean(navigator.canShare({ files: [file] }));
    } catch (_) {
      return false;
    }
  }

  function downloadBlob(blob, filename) {
    const name = filename || FILENAME;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.style.display = "none";
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
    }
  }

  function shareOrDownload(result, options) {
    const filename = (options && options.filename) || FILENAME;
    return generateStoryBlob(result, options).then(function (blob) {
      let file = null;
      if (typeof File === "function") {
        try {
          file = new File([blob], filename, { type: "image/png" });
        } catch (_) {
          file = null;
        }
      }

      if (canShareFiles(file)) {
        const rank = safeString(result && result.rank, "");
        const shareData = {
          files: [file],
          title: rank ? "2027 おみくじ｜" + rank : "2027 おみくじ",
          text: rank ? "2027 おみくじの結果は「" + rank + "」でした" : "2027 おみくじ"
        };
        return navigator.share(shareData).then(
          function () {
            return { method: "share", status: "shared", filename: filename };
          },
          function (err) {
            if (err && err.name === "AbortError") {
              return { method: "share", status: "cancelled", filename: filename };
            }
            // iOS等でのユーザー操作失効時など共有不可だった場合は保存へフォールバック
            downloadBlob(blob, filename);
            return { method: "download", status: "downloaded", filename: filename };
          }
        );
      }

      downloadBlob(blob, filename);
      return { method: "download", status: "downloaded", filename: filename };
    });
  }

  // ページ表示後にフォントを先読みし、共有クリック時の遅延を抑える
  if (typeof window !== "undefined") {
    warmFonts();
  }

  const STORY_SHARE = {
    CANVAS_WIDTH: CANVAS_WIDTH,
    CANVAS_HEIGHT: CANVAS_HEIGHT,
    FILENAME: FILENAME,
    wrapText: wrapText,
    getSiteUrl: getSiteUrl,
    drawStoryCard: drawStoryCard,
    generateStoryBlob: generateStoryBlob,
    canShareFiles: canShareFiles,
    downloadBlob: downloadBlob,
    shareOrDownload: shareOrDownload
  };

  if (root) {
    root.STORY_SHARE = STORY_SHARE;
  }
  if (typeof module === "object" && module.exports) {
    module.exports = STORY_SHARE;
  }
})(typeof window !== "undefined" ? window : globalThis);
