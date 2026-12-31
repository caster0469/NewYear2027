(function (root) {
  "use strict";

  // 運勢5種と重み（合計100）
  const FORTUNES = [
    { rank: "大吉", seal: "大", weight: 18 },
    { rank: "中吉", seal: "中", weight: 24 },
    { rank: "小吉", seal: "小", weight: 22 },
    { rank: "吉", seal: "吉", weight: 22 },
    { rank: "末吉", seal: "末", weight: 14 }
  ];

  // 一言メッセージ: 導入10 × 行動10 × 結び10 = 1,000通り
  const MESSAGE_PARTS = {
    intros: [
      "清らかな空気が満ちてきました。",
      "足元をそっと見直す好機です。",
      "焦らず歩みを進める時期です。",
      "柔らかな光が差し込んでいます。",
      "小さな変化が芽吹く頃合いです。",
      "落ち着いた時間ほど力が宿ります。",
      "良い巡りがすぐ近くまで来ています。",
      "これまでの工夫が活きる時です。",
      "肩の力を抜いて過ごせる一節です。",
      "次の景色へ目を向ける節目です。"
    ],
    actions: [
      "丁寧な言葉をひとつ選ぶと、",
      "無理のない一歩を踏み出すと、",
      "身の回りの余白を整えておくと、",
      "周囲の声にゆっくり耳を傾けると、",
      "身近な楽しみを大切に味わうと、",
      "感謝の気持ちを素直に伝えると、",
      "自分のペースを守って動くと、",
      "視点をひとつ広げてみると、",
      "温かな対話を重ねていくと、",
      "できることから気楽に始めると、"
    ],
    endings: [
      "思わぬ追い風を味方にできます。",
      "穏やかな実りが自然と育ちます。",
      "心地よい調和が生まれていきます。",
      "良きご縁が静かに結びつきます。",
      "先の見通しが明るく開けていきます。",
      "確かな手応えがじんわり残ります。",
      "嬉しい知らせが届きやすくなります。",
      "自分らしい流れが戻ってきます。",
      "迷いなく前へ進みやすくなります。",
      "豊かな一年へとつながっていきます。"
    ]
  };

  // 日本の伝統色28色（メイン色 × 差し色、同色除外で 28 × 27 = 756通り）
  const TRADITIONAL_COLORS = [
    { name: "朱色", hex: "#D93322" },
    { name: "茜色", hex: "#B7282E" },
    { name: "紅梅色", hex: "#F2A0A1" },
    { name: "退紅", hex: "#D69090" },
    { name: "珊瑚色", hex: "#F5B1AA" },
    { name: "琥珀色", hex: "#BF783A" },
    { name: "山吹色", hex: "#F8B500" },
    { name: "金茶", hex: "#C7802D" },
    { name: "黄金", hex: "#BFA05E" },
    { name: "芥子色", hex: "#D0AF4C" },
    { name: "若草色", hex: "#93B881" },
    { name: "萌黄", hex: "#AACF53" },
    { name: "松葉色", hex: "#4F6F46" },
    { name: "青磁色", hex: "#7EBEA5" },
    { name: "浅葱色", hex: "#33A6B8" },
    { name: "藍色", hex: "#165E83" },
    { name: "紺色", hex: "#223A70" },
    { name: "群青色", hex: "#4C6CB3" },
    { name: "空色", hex: "#A0D8EF" },
    { name: "藤色", hex: "#BBBCDE" },
    { name: "桔梗色", hex: "#5654A2" },
    { name: "菖蒲色", hex: "#CC7EB1" },
    { name: "牡丹色", hex: "#E7609E" },
    { name: "栗色", hex: "#762F07" },
    { name: "胡桃色", hex: "#A86F4C" },
    { name: "生成り", hex: "#E6DEC8" },
    { name: "利休鼠", hex: "#888E7E" },
    { name: "墨色", hex: "#1C1C19" }
  ];

  // 願望パーツ（6 × 6 = 36通り）
  const WISH_PARTS = {
    leads: [
      "急がず丁寧に向き合えば、",
      "身近な協力を得ながら進めば、",
      "素直な気持ちを持ち続ければ、",
      "時期を見極めて動き出せば、",
      "小さな準備を怠らなければ、",
      "思いを言葉にして伝えれば、"
    ],
    tails: [
      "春以降に自然と形になる。",
      "思いがけぬ良縁とともに叶う。",
      "望む方向へ穏やかに道が開く。",
      "一つずつ着実に実を結ぶ。",
      "納得のいく答えにたどり着く。",
      "良い知らせを伴って整っていく。"
    ]
  };

  // 開運行動パーツ（6 × 8 = 48通り）
  const ACTION_PARTS = {
    whens: [
      "朝いちばんに",
      "昼のひと息に",
      "夕暮れどきに",
      "夜の静かな時間に",
      "ひと区切りついたときに",
      "週末の余白に"
    ],
    whats: [
      "大切にしたい一言を書き出す",
      "机の上や棚を五分だけ整える",
      "温かいお茶を淹れて深呼吸する",
      "大切な人へ短い感謝を送る",
      "窓を開けて季節の空気を入れ替える",
      "今年学びたいことを三つ記す",
      "お気に入りの音楽を一曲ゆっくり聴く",
      "背筋を伸ばして空を眺める"
    ]
  };

  function pickRandom(list, rng) {
    const r = typeof rng === "function" ? rng() : Math.random();
    return list[Math.floor(r * list.length) % list.length];
  }

  function pickWeightedFortune(rng) {
    const totalWeight = FORTUNES.reduce(function (sum, item) {
      return sum + item.weight;
    }, 0);
    const r = typeof rng === "function" ? rng() : Math.random();
    let cursor = r * totalWeight;

    for (let i = 0; i < FORTUNES.length; i += 1) {
      cursor -= FORTUNES[i].weight;
      if (cursor < 0) {
        return FORTUNES[i];
      }
    }
    return FORTUNES[FORTUNES.length - 1];
  }

  function pickColorPair(rng) {
    const mainIndex = Math.floor((typeof rng === "function" ? rng() : Math.random()) * TRADITIONAL_COLORS.length) % TRADITIONAL_COLORS.length;
    const accentOffset = Math.floor((typeof rng === "function" ? rng() : Math.random()) * (TRADITIONAL_COLORS.length - 1));
    const accentIndex = (mainIndex + 1 + accentOffset) % TRADITIONAL_COLORS.length;

    return {
      mainColor: TRADITIONAL_COLORS[mainIndex],
      accentColor: TRADITIONAL_COLORS[accentIndex]
    };
  }

  function drawFortune(rng) {
    const rankInfo = pickWeightedFortune(rng);
    const colors = pickColorPair(rng);

    return {
      rank: rankInfo.rank,
      seal: rankInfo.seal,
      message:
        pickRandom(MESSAGE_PARTS.intros, rng) +
        pickRandom(MESSAGE_PARTS.actions, rng) +
        pickRandom(MESSAGE_PARTS.endings, rng),
      wish: pickRandom(WISH_PARTS.leads, rng) + pickRandom(WISH_PARTS.tails, rng),
      mainColor: { name: colors.mainColor.name, hex: colors.mainColor.hex },
      accentColor: { name: colors.accentColor.name, hex: colors.accentColor.hex },
      action: pickRandom(ACTION_PARTS.whens, rng) + pickRandom(ACTION_PARTS.whats, rng)
    };
  }

  function isValidColor(color) {
    return Boolean(
      color &&
        typeof color === "object" &&
        typeof color.name === "string" &&
        color.name.length > 0 &&
        typeof color.hex === "string" &&
        /^#[0-9A-Fa-f]{6}$/.test(color.hex)
    );
  }

  function isValidResult(item) {
    if (!item || typeof item !== "object") return false;
    const rankExists = FORTUNES.some(function (f) {
      return f.rank === item.rank;
    });
    return (
      rankExists &&
      typeof item.seal === "string" &&
      typeof item.message === "string" &&
      typeof item.wish === "string" &&
      typeof item.action === "string" &&
      isValidColor(item.mainColor) &&
      isValidColor(item.accentColor) &&
      item.mainColor.hex !== item.accentColor.hex
    );
  }

  const OMIKUJI_DATA = {
    fortunes: FORTUNES,
    messageParts: MESSAGE_PARTS,
    colors: TRADITIONAL_COLORS,
    wishParts: WISH_PARTS,
    actionParts: ACTION_PARTS,
    stats: {
      messageCombinations:
        MESSAGE_PARTS.intros.length *
        MESSAGE_PARTS.actions.length *
        MESSAGE_PARTS.endings.length,
      colorPairCombinations: TRADITIONAL_COLORS.length * (TRADITIONAL_COLORS.length - 1),
      wishCombinations: WISH_PARTS.leads.length * WISH_PARTS.tails.length,
      actionCombinations: ACTION_PARTS.whens.length * ACTION_PARTS.whats.length
    },
    drawFortune: drawFortune,
    isValidResult: isValidResult
  };

  if (root) {
    root.OMIKUJI_DATA = OMIKUJI_DATA;
  }
  if (typeof module === "object" && module.exports) {
    module.exports = OMIKUJI_DATA;
  }
})(typeof window !== "undefined" ? window : globalThis);
