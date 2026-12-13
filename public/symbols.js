/* kult-archive — 표식 구조 도식 (직접 그린 SVG)
   공식 로고를 복제하지 않고, 원·선·꽃잎의 개수와 배치만 추상화한 참고 도식입니다.
   각 함수는 viewBox 0 0 100 100 안쪽 마크업을 문자열로 돌려줍니다. */
(function (root) {
  "use strict";

  var INK = "#e9e5dc";
  var DIM = "#6f7987";

  function c(list, i, fallback) {
    return (list && list[i]) || fallback || INK;
  }
  function pt(cx, cy, r, deg) {
    var a = (deg - 90) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }
  function f(n) { return Math.round(n * 10) / 10; }
  function line(x1, y1, x2, y2, stroke, w, extra) {
    return '<line x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) +
      '" stroke="' + stroke + '" stroke-width="' + (w || 2) + '" stroke-linecap="round"' + (extra || "") + '></line>';
  }
  function circle(cx, cy, r, stroke, w, fill) {
    return '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="' + (fill || "none") +
      '" stroke="' + (stroke || "none") + '" stroke-width="' + (w || 2) + '"></circle>';
  }
  function path(d, stroke, w, fill, extra) {
    return '<path d="' + d + '" fill="' + (fill || "none") + '" stroke="' + (stroke || "none") +
      '" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round"' + (extra || "") + '></path>';
  }
  function ellipse(cx, cy, rx, ry, stroke, w, rot) {
    return '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(rx) + '" ry="' + f(ry) +
      '" fill="none" stroke="' + stroke + '" stroke-width="' + (w || 2) + '"' +
      (rot ? ' transform="rotate(' + rot + " " + f(cx) + " " + f(cy) + ')"' : "") + '></ellipse>';
  }

  /* 어두운 카드 배경에서 읽히도록, 너무 어두운 색은 밝은 잉크로 바꾼다. */
  function readable(hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length !== 6) return INK;
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 70 ? INK : hex;
  }

  var ART = {
    /* 표식이 확인되지 않은 단체 */
    none: function () {
      return '<rect x="18" y="18" width="64" height="64" fill="none" stroke="' + DIM +
        '" stroke-width="1.5" stroke-dasharray="4 5"></rect>' +
        line(30, 70, 70, 30, DIM, 1.2, ' opacity=".7"');
    },

    /* 하늘궁 — 한옥 본관·간판 구조 (지붕·기둥 배치만 추상화) */
    haneulgungGate: function (col) {
      var roof = c(col, 0, "#E9E5DC");
      var gold = c(col, 1, "#B8A06A");
      var s = "";
      s += path("M8,42 L50,22 L92,42", roof, 2.4);
      s += line(6, 45, 94, 45, roof, 1.6, ' opacity=".55"');
      s += line(28, 22, 72, 22, gold, 2.2);
      s += line(30, 45, 30, 82, roof, 2);
      s += line(50, 45, 50, 82, roof, 2);
      s += line(70, 45, 70, 82, roof, 2);
      s += line(22, 82, 78, 82, roof, 2);
      s += circle(50, 12, 6, gold, 1.8);
      return s;
    },

    /* 신천지 — 성곽 도시 */
    scjCitadel: function (col) {
      var s = circle(50, 50, 48, c(col, 0, "#7CC7E8"), 2);
      s += circle(50, 50, 44, c(col, 1, "#D8232A"), 1.4);
      s += '<rect x="18" y="18" width="64" height="64" fill="none" stroke="' + c(col, 2, "#1F6FB2") + '" stroke-width="3"></rect>';
      var gold = c(col, 3, "#F2A900");
      [[38, 18, 38, 11], [50, 18, 50, 11], [62, 18, 62, 11],
       [38, 82, 38, 89], [50, 82, 50, 89], [62, 82, 62, 89],
       [18, 38, 11, 38], [18, 50, 11, 50], [18, 62, 11, 62],
       [82, 38, 89, 38], [82, 50, 89, 50], [82, 62, 89, 62]].forEach(function (t) {
        s += line(t[0], t[1], t[2], t[3], gold, 2.6);
      });
      [[34, 34], [66, 34], [34, 66], [66, 66]].forEach(function (p) {
        s += circle(p[0], p[1], 7, "#4CA64C", 2);
      });
      s += '<rect x="44" y="44" width="12" height="12" fill="none" stroke="' + INK + '" stroke-width="2"></rect>';
      s += line(50, 44, 50, 56, INK, 1.2);
      s += line(44, 50, 56, 50, INK, 1.2);
      return s;
    },

    /* 통일교 — 12방사선 바퀴 */
    ffwpuWheel: function (col) {
      var gold = c(col, 0, "#C9A227");
      var s = circle(50, 50, 46, gold, 2) + circle(50, 50, 10, gold, 2);
      for (var i = 0; i < 12; i++) {
        var deg = i * 30;
        var a = pt(50, 50, 10, deg), b = pt(50, 50, 46, deg);
        var thick = deg % 90 === 0;
        s += line(a[0], a[1], b[0], b[1], gold, thick ? 4.2 : 1.4);
      }
      return s;
    },

    /* 통일교 — 태양 아래 가족 */
    ffwpuFamily: function (col) {
      var g = c(col, 0, "#0E5C4B");
      var s = circle(50, 50, 46, g, 2);
      s += circle(50, 30, 8, g, 2);
      for (var i = 0; i < 8; i++) {
        var a = pt(50, 30, 12.5, i * 45), b = pt(50, 30, 15.5, i * 45);
        s += line(a[0], a[1], b[0], b[1], g, 1.2);
      }
      s += path("M50 44 C46 40 40 42 40 47 C40 51 46 55 50 58 C54 55 60 51 60 47 C60 42 54 40 50 44 Z", g, 1.6);
      [[38, 64], [50, 60], [62, 64]].forEach(function (p, idx) {
        s += circle(p[0], p[1], 4, g, 1.6, idx === 1 ? g : "none");
        s += path("M" + (p[0] - 6) + " " + (p[1] + 16) + " Q" + p[0] + " " + (p[1] + 3) + " " + (p[0] + 6) + " " + (p[1] + 16), g, 1.6);
      });
      return s;
    },

    /* 하나님의교회 — 지구본 링 */
    globeRing: function (col) {
      var b = c(col, 0, "#1F76BC");
      var s = circle(50, 50, 45, b, 9) + circle(50, 50, 30, b, 1.6);
      s += ellipse(50, 50, 12, 30, b, 1.3) + ellipse(50, 50, 24, 30, b, 1.3);
      s += line(50, 20, 50, 80, b, 1.3) + line(20, 50, 80, 50, b, 1.3);
      s += path("M23 36 H77 M20 50 H80 M23 64 H77", b, 1.3);
      return s;
    },

    /* JMS — 비둘기 원 */
    doveCircle: function (col) {
      var b = c(col, 0, "#5B9BD5");
      var s = '<circle cx="50" cy="50" r="46" fill="' + b + '"></circle>';
      s += circle(50, 50, 49, b, 1.4, "none");
      s += '<circle cx="50" cy="50" r="49" fill="none" stroke="' + b +
        '" stroke-width="1.4" stroke-dasharray="2 3.4" opacity=".85"></circle>';
      s += path("M26 60 C33 38 54 30 68 37 C60 41 55 46 50 52 C43 63 33 65 26 60 Z", "#ffffff", 0, "#ffffff");
      s += path("M45 52 C50 50 56 52 58 56", b, 1.2);
      return s;
    },

    /* IYF — 레터링 + 잎 */
    iyf: function (col) {
      var b = c(col, 0, "#1F4E9C"), g = c(col, 1, "#4CAF50");
      var s = "";
      [14, 40, 66].forEach(function (x, i) {
        s += '<rect x="' + x + '" y="46" width="20" height="22" rx="4" fill="none" stroke="' + b + '" stroke-width="2.6"></rect>';
        if (i === 0) s += line(x + 10, 51, x + 10, 63, b, 2.6);
        if (i === 1) s += path("M" + (x + 5) + " 51 L" + (x + 10) + " 62 L" + (x + 15) + " 51", b, 2.4);
        if (i === 2) s += path("M" + (x + 6) + " 51 L" + (x + 6) + " 63 M" + (x + 6) + " 51 L" + (x + 14) + " 51 M" + (x + 6) + " 57 L" + (x + 12) + " 57", b, 2.4);
      });
      s += path("M12 40 C30 18 68 16 86 34", g, 4);
      return s;
    },

    /* 천부교 — 비둘기와 감람나무 잎 */
    doveLeaf: function (col) {
      var g = c(col, 0, "#6B8E6B");
      var s = path("M20 60 C28 42 44 32 58 35 L74 26 L66 41 C74 50 68 64 52 66 C38 68 27 66 20 60 Z", g, 2.2, "rgba(107,142,107,.18)");
      s += ellipse(76, 33, 9, 3.4, "#4CA64C", 1.8, -30);
      s += line(68, 35, 84, 31, "#4CA64C", 1);
      s += circle(30, 55, 1.6, g, 0, g);
      return s;
    },

    /* 영생교 — 보라 둥근 문장 */
    purpleBloom: function (col) {
      var p = c(col, 0, "#7B3FA0");
      var s = circle(50, 50, 44, p, 2);
      for (var i = 0; i < 5; i++) {
        var q = pt(50, 50, 26, i * 72);
        s += circle(q[0], q[1], 9, p, 1.8);
      }
      s += circle(50, 50, 5, p, 1.6, p);
      return s;
    },

    /* 여호와의 증인 — JW.ORG 사각형 */
    jwSquare: function (col) {
      var b = c(col, 0, "#2E5A88");
      var s = '<rect x="24" y="24" width="52" height="52" fill="' + b + '"></rect>';
      s += '<rect x="35" y="37" width="30" height="7" fill="#ffffff" opacity=".95"></rect>';
      s += '<rect x="29" y="51" width="42" height="5" fill="#ffffff" opacity=".8"></rect>';
      return s;
    },

    /* 안식교 — 성경·십자가·불꽃 */
    adventSymbol: function (col) {
      var b = c(col, 0, "#1F4E79");
      var s = "";
      s += path("M50 46 C41 37 45 25 55 15", b, 2.4);
      s += path("M50 46 C50 34 50 26 50 17", b, 2.4);
      s += path("M50 46 C59 37 61 25 56 18", b, 2.4);
      s += line(50, 46, 50, 64, b, 3);
      s += line(42, 54, 58, 54, b, 3);
      s += path("M28 72 L50 65 L72 72 L72 80 L50 73 L28 80 Z", b, 2.2);
      return s;
    },

    /* 몰몬교 — 주춧돌·아치·그리스도상 */
    cornerstoneArch: function (col) {
      var k = c(col, 0, "#B9B3A6");
      var s = '<rect x="24" y="58" width="52" height="22" fill="none" stroke="' + k + '" stroke-width="2"></rect>';
      s += path("M32 58 L32 36 Q50 18 68 36 L68 58", k, 2);
      s += circle(50, 41, 4.6, k, 1.8, k);
      s += path("M50 46 L50 56 M38 47 Q50 41 62 47", k, 2);
      s += line(30, 84, 70, 84, k, 2);
      return s;
    },

    /* 전능신교 — 초승달·십자가·별 */
    crescentStar: function (col) {
      var b = c(col, 0, "#1B4E9B");
      var s = path("M62 22 A30 30 0 1 0 62 78 A24 24 0 1 1 62 22 Z", b, 0, b);
      s += line(34, 52, 34, 66, INK, 2.4) + line(27, 58, 41, 58, INK, 2.4);
      s += path("M72 24 L75 32 L83 35 L75 38 L72 46 L69 38 L61 35 L69 32 Z", INK, 0, INK);
      return s;
    },

    /* 한국SGI — 팔엽연화 */
    eightPetal: function (col) {
      var b = c(col, 0, "#1F4E9C");
      var s = "";
      for (var i = 0; i < 8; i++) {
        var a = i * 45 * Math.PI / 180;
        var cx = 50 + Math.sin(a) * 24, cy = 50 - Math.cos(a) * 24;
        s += '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="8" ry="21" fill="none" stroke="' + b +
          '" stroke-width="1.8" transform="rotate(' + (i * 45) + " " + f(cx) + " " + f(cy) + ')"></ellipse>';
      }
      s += circle(50, 50, 8, b, 2);
      return s;
    },

    /* 천리교 — 매화 오엽 */
    plumFive: function (col) {
      var p = c(col, 0, "#6B4C9A");
      var s = circle(50, 50, 46, p, 1.2, "none");
      for (var i = 0; i < 5; i++) {
        var q = pt(50, 50, 22, i * 72);
        s += circle(q[0], q[1], 11, p, 2);
      }
      s += circle(50, 50, 5, p, 1.8);
      return s;
    },

    /* 대순진리회 — 삼원·사대 */
    threeRings: function (col) {
      var blue = c(col, 0, "#1F4E9C"), red = c(col, 1, "#C0392B"), gold = c(col, 2, "#E0B000");
      var s = circle(50, 50, 46, red, 2) + circle(50, 50, 30, red, 2) + circle(50, 50, 16, red, 2);
      [[0], [90], [180], [270]].forEach(function (d) {
        var a = pt(50, 50, 16, d[0]), b = pt(50, 50, 46, d[0]);
        s += line(a[0], a[1], b[0], b[1], blue, 5);
        var n = pt(50, 50, 50, d[0]);
        s += circle(n[0], n[1], 3, red, 1.6, red);
      });
      s += circle(50, 50, 5, gold, 0, gold);
      return s;
    },

    /* 증산도 — 나선 */
    spiral: function (col) {
      var b = c(col, 0, "#1F5FA8");
      var s = circle(50, 50, 46, b, 2);
      s += path("M50 50 C56 46 62 51 58 57 C53 65 41 61 39 50 C37 37 53 30 64 39", b, 3);
      return s;
    },

    /* 단월드 — 붓터치와 궤도 */
    brushArc: function (col) {
      var blue = c(col, 0, "#1F4E79"), red = c(col, 1, "#E31E24");
      var s = path("M16 66 Q50 22 84 58", blue, 2);
      s += path("M50 28 C55 34 56 44 50 52 C44 44 45 34 50 28 Z", red, 1.4, red);
      s += line(50, 46, 38, 38, red, 4) + line(50, 46, 62, 38, red, 4);
      s += line(50, 52, 50, 64, red, 4);
      s += '<rect x="34" y="72" width="32" height="4" fill="' + blue + '" opacity=".75"></rect>';
      return s;
    },

    /* 마리아의 구원방주 — 방주 */
    ark: function (col) {
      var sky = c(col, 0, "#67C1FF"), blue = c(col, 1, "#046FD9"), navy = c(col, 2, "#171C60");
      var s = path("M14 62 L86 62 L76 80 L24 80 Z", blue, 2.2, "none");
      s += line(50, 62, 50, 34, navy, 2);
      s += '<rect x="50" y="34" width="16" height="7" fill="' + blue + '"></rect>';
      s += line(50, 46, 62, 46, navy, 1.6);
      s += '<rect x="62" y="42" width="11" height="5" fill="' + sky + '"></rect>';
      s += path("M16 58 Q23 51 30 58 Q26 56 22 58 Q19 57 16 58 Z", sky, 1.4, sky);
      s += circle(48, 50, 3, navy, 1.4, navy);
      s += path("M48 53 L48 62", navy, 2.4);
      return s;
    },

    /* 베이사이드 — 스카풀라와 묵주 */
    scapularRosary: function (col) {
      var brown = c(col, 0, "#8B5E3C"), gold = c(col, 1, "#C9A227");
      var s = '<rect x="34" y="26" width="13" height="24" fill="rgba(139,94,60,.35)" stroke="' + brown + '" stroke-width="1.6"></rect>';
      s += '<rect x="53" y="26" width="13" height="24" fill="rgba(139,94,60,.35)" stroke="' + brown + '" stroke-width="1.6"></rect>';
      s += line(47, 26, 53, 26, brown, 1.4);
      for (var i = 0; i < 10; i++) {
        var q = pt(50, 74, 13, i * 36);
        s += circle(q[0], q[1], 2.4, gold, 1.4);
      }
      s += line(50, 61, 50, 57, gold, 1.6) + line(47, 59, 53, 59, gold, 1.6);
      return s;
    },

    /* 기독교복음침례회(EBCWORLD) — 대각 궤도선이 지나는 지구본 위로 날아오르는 비둘기 */
    ebcGlobeDove: function (col) {
      var deep = c(col, 0, "#1E4C9A");
      var mid = c(col, 1, "#2E74C0");
      var gleam = c(col, 2, "#BFDCF2");
      var ink = c(col, 3, "#1B1F26");
      var s = circle(45, 62, 31, deep, 1.4, mid);
      s += '<ellipse cx="42" cy="70" rx="19" ry="13" fill="#8FC0E8" opacity=".38"></ellipse>';
      s += '<ellipse cx="45" cy="62" rx="31" ry="13" fill="none" stroke="' + deep + '" stroke-width="1.1" opacity=".45"></ellipse>';
      s += '<ellipse cx="45" cy="62" rx="14" ry="31" fill="none" stroke="' + deep + '" stroke-width="1.1" opacity=".45"></ellipse>';
      s += '<path d="M15.6 68.8 Q45 84.3 74.5 55.8" fill="none" stroke="' + gleam + '" stroke-width="1.6" opacity=".85"></path>';
      s += '<path d="M22.7 46.5 Q45 37.8 72.9 45" fill="none" stroke="' + gleam + '" stroke-width="1.2" opacity=".55"></path>';
      /* 뒤 날개 — 몸통 뒤로 세운 작은 날개 */
      s += path("M41 26 C38 17 39 9 45 3 C49 10 51 17 50 24 Z", ink, 2.4, "#ffffff");
      /* 몸통 — 머리·가슴·부채꼴 꽁지 */
      s += path("M23 30 C26 23 32 19 37 21 C41 22 43 24 44 27 C50 26 56 26 61 29 " +
        "C70 29 78 31 79 34 C78 38 70 41 62 41 C54 42 44 41 38 37 C32 35 26 33 23 30 Z",
        ink, 2.4, "#ffffff");
      s += line(64, 33, 77, 30, ink, 1.2, ' opacity=".55"');
      s += line(65, 35, 78, 35, ink, 1.2, ' opacity=".55"');
      s += line(64, 37, 75, 39, ink, 1.2, ' opacity=".55"');
      /* 앞 날개 — 위로 치켜든 큰 날개 */
      s += path("M41 27 C44 14 50 4 58 1 C60 10 62 19 67 27 C58 25 48 25 41 27 Z", ink, 2.4, "#ffffff");
      s += line(46, 26, 52, 9, ink, 1.2, ' opacity=".55"');
      s += line(51, 26, 57, 11, ink, 1.2, ' opacity=".55"');
      s += line(56, 26, 62, 16, ink, 1.2, ' opacity=".55"');
      return s;
    },

    /* 생명의말씀선교회 — 위·경선 격자 지구본 앞의 흰 비둘기 */
    lwmGlobeDove: function (col) {
      var sea = c(col, 0, "#23B2E8");
      var navy = c(col, 1, "#005197");
      var cx = 44, cy = 50, r = 40;
      var s = circle(cx, cy, r, navy, 1.2, sea);
      /* 대륙 — 추상 실루엣 */
      s += path("M14 30 C20 24 30 22 36 26 C42 30 40 36 34 37 C28 38 20 36 16 33 Z", navy, 0, navy);
      s += path("M44 66 C48 62 55 62 58 66 C61 70 57 75 52 75 C47 75 42 70 44 66 Z", navy, 0, navy);
      s += path("M10 44 C14 40 20 40 22 44 C24 48 18 51 14 50 C11 49 9 47 10 44 Z", navy, 0, navy);
      /* 위·경선 격자 */
      s += '<g stroke="#ffffff" fill="none" stroke-width="1">';
      s += line(4, 50, 84, 50, "#ffffff", 1);
      s += line(8, 30, 80, 30, "#ffffff", 1);
      s += line(8, 70, 80, 70, "#ffffff", 1);
      s += line(44, 10, 44, 90, "#ffffff", 1);
      s += '<ellipse cx="44" cy="50" rx="14" ry="40"></ellipse>';
      s += '<ellipse cx="44" cy="50" rx="28" ry="40"></ellipse>';
      s += "</g>";
      /* 꽁지 — 오른쪽 아래로 펼친 깃부채 */
      s += '<g transform="translate(-3.7 -1) scale(1.06)">';
      s += path("M63 58 L82 53 Q78.8 58 89 63 Q79.5 65.7 84 75 Q73.5 71.7 72 80 Z", navy, 1.6, "#ffffff");
      s += line(63, 58, 79.4, 58, navy, 1, ' opacity=".85"');
      s += line(63, 58, 80.2, 66, navy, 1, ' opacity=".85"');
      s += line(63, 58, 74, 72.2, navy, 1, ' opacity=".85"');
      /* 먼 날개 — 오른쪽 위 */
      s += path("M64 43 L71 19 Q71.7 28.7 79 26 Q75.9 34.3 83 35 Z", navy, 1.6, "#ffffff");
      s += line(64, 43, 72, 28, navy, 1, ' opacity=".85"');
      s += line(64, 43, 76.4, 33.9, navy, 1, ' opacity=".85"');
      /* 가까운 날개 — 위로 편 큰 날개 */
      s += path("M50 45 L34 21 Q42 25.4 43 13 Q48.3 22.3 52 12 Q54.2 24 60 18 Z", navy, 1.6, "#ffffff");
      s += line(50, 45, 41.6, 24.6, navy, 1, ' opacity=".85"');
      s += line(50, 45, 48.2, 21.3, navy, 1, ' opacity=".85"');
      s += line(50, 45, 54.4, 23.1, navy, 1, ' opacity=".85"');
      /* 몸통 — 부리·눈 */
      s += path("M26 50 C27 41 36 37 46 40 C57 43 66 49 70 57 C67 63 56 66 46 64 C36 62 27 56 26 50 Z", navy, 1.8, "#ffffff");
      s += path("M27 45 L17 49 L27 54 Z", navy, 1.5, "#ffffff");
      s += circle(31, 47, 1.5, navy, 0, navy);
      s += "</g>";
      return s;
    },

    /* 인터콥(InterCP) — 3색 호가 맞물려 도는 원형 볼텍스 고리 + 짙은 남색 코어 */
    intercopVortex: function (col) {
      var ring = [c(col, 0, "#E03E6C"), c(col, 1, "#8CC63F"), c(col, 2, "#00AEEF")];
      var navy = c(col, 3, "#2B3990");
      var starts = [-142, -22, 98];
      var s = "";
      for (var i = 0; i < 3; i++) {
        var r = i === 1 ? 37.5 : 42;
        var a0 = pt(50, 50, r, starts[i]);
        var a1 = pt(50, 50, r, starts[i] + 114);
        s += '<path d="M' + f(a0[0]) + ' ' + f(a0[1]) + ' A' + r + ' ' + r + ' 0 0 1 ' +
          f(a1[0]) + ' ' + f(a1[1]) + '" fill="none" stroke="' + ring[i] +
          '" stroke-width="9" stroke-linecap="round"></path>';
      }
      /* 회전 방향을 읽히게 하는 안쪽 호 */
      s += path("M23 64 A31 31 0 0 1 69 23", INK, 1.2, "none", ' opacity=".22"');
      /* 중앙 코어 — 짙은 남색 원과 'InterCP' 레터링 */
      s += circle(50, 50, 21, "#ffffff", 1.1, navy);
      s += '<text x="50" y="53.4" text-anchor="middle" font-family="system-ui, \'Segoe UI\', Arial, sans-serif" font-size="11" font-weight="700" letter-spacing=".2" fill="#ffffff">InterCP</text>';
      return s;
    },

    /* 사랑제일교회 — 펼친 성경 위의 성령 불꽃 세 갈래와 흰 십자가 */
    sarangjeilFlame: function (col) {
      var gold = c(col, 0, "#F3B328");
      var red = c(col, 1, "#E11D48");
      var orange = c(col, 2, "#F97316");
      var yellow = c(col, 3, "#FACC15");
      var edge = "#B97E0C";
      var s = "";
      /* 성령의 불꽃 — 세 갈래가 왼쪽으로 비켜 서고 바닥은 책에 가린다 */
      s += path("M52 80 C44 58 46 30 57 10 C56 26 67 36 65 52 C64 66 59 76 52 80 Z", red, 1.2, red);
      s += path("M50 80 C44 62 39 42 42 20 C48 40 54 58 55 80 Z", orange, 1, orange);
      s += path("M48 80 C43 70 37 56 36 36 C42 55 47 68 49 80 Z", yellow, 0.8, yellow);
      /* 펼친 성경 — 좌우 두 면과 책등 */
      s += path("M50 70 C41 63 28 61 14 65 L14 80 C28 76 41 78 50 86 Z", edge, 1.5, gold);
      s += path("M50 70 C59 63 72 61 86 65 L86 80 C72 76 59 78 50 86 Z", edge, 1.5, gold);
      s += line(50, 70, 50, 86, edge, 1.4);
      s += path("M21 70.5 C31 69 41 72 47 76", edge, 0.9, "none", ' opacity=".55"');
      s += path("M79 70.5 C69 69 59 72 53 76", edge, 0.9, "none", ' opacity=".55"');
      /* 중앙의 흰 십자가 */
      s += '<rect x="47.5" y="23" width="4.8" height="48" rx=".8" fill="#ffffff"></rect>';
      s += '<rect x="38.6" y="36" width="22.6" height="4.8" rx=".8" fill="#ffffff"></rect>';
      return s;
    },

    /* 다락방(세계복음화전도협회) — 두꺼운 원형 테두리 안의 D 기둥·큰 호와,
       아래 왼쪽에서 오른쪽 위로 비스듬히 맞물려 올라가는 익투스 물고기 */
    darakbangSeal: function (col) {
      /* 씰은 흑백 두 색 인쇄물이라, 어두운 카드 위에서 읽히도록 흰 선으로 그린다. */
      var ink = c(col, 1, INK);
      var s = circle(50, 50, 44, ink, 6);
      s += '<circle cx="50" cy="50" r="41" fill="none" stroke="' + ink +
        '" stroke-width="1" opacity=".45"></circle>';
      /* D — 수직 기둥에서 기둥 머리를 돌아 오른쪽으로 감아 내려오는 큰 호 (한 줄기) */
      s += path("M36.5 74 L36.5 27 C44 21.5 57 20.6 66 23.8 C78 28 84 36 84 47 " +
        "C84 58 75 71 56 72.5", ink, 6.4);
      /* 익투스 — 아래 왼쪽 끝에서 오른쪽 위 끝으로 이어지는 물고기 몸통 두 호 */
      s += path("M44 67 Q58 47 80 42", ink, 3);
      s += path("M44 67 Q75 66 80 42", ink, 3);
      /* 꼬리 — 오른쪽 위로 뻗어 D의 호와 맞물리는 작은 지느러미 */
      s += path("M79 43.5 L86 36 L85 48 Z", ink, 1.3, ink);
      /* 눈 */
      s += circle(54, 62, 1.5, ink, 0, ink);
      return s;
    },

    /* 만민중앙교회 — 돔과 십자가 있는 성전 정면 실루엣 */
    manminFacade: function (col) {
      var b = c(col, 0, "#1F64C3");
      var s = "";
      /* 꼭대기 십자 */
      s += line(50, 8, 50, 24, b, 3);
      s += line(44.5, 14, 55.5, 14, b, 3);
      /* 중앙 돔 */
      s += path("M31 54 C33 37 41 27 50 26 C59 27 67 37 69 54", b, 2.6);
      /* 돔 아래 띠 */
      s += '<rect x="24" y="54" width="52" height="7" fill="none" stroke="' + b + '" stroke-width="2.2"></rect>';
      /* 열주 — 기둥과 바닥 */
      [29, 36, 43, 57, 64, 71].forEach(function (x) {
        s += line(x, 61, x, 80, b, 1.8);
      });
      s += line(22, 80, 78, 80, b, 2.4);
      s += line(20, 85, 80, 85, b, 1.6);
      /* 좌우 탑 — 뾰족지붕과 기둥 */
      [[15], [85]].forEach(function (p) {
        var x = p[0];
        s += path("M" + x + " 78 L" + x + " 50 L" + (x + (x < 50 ? 4 : -4)) + " 43 L" + (x + (x < 50 ? 4 : -4)) + " 50 L" + (x + (x < 50 ? 4 : -4)) + " 78", b, 2);
      });
      /* 좌우 난간 */
      s += line(13, 61, 24, 61, b, 1.6) + line(76, 61, 87, 61, b, 1.6);
      return s;
    },

    /* 평강제일교회 — 방패 문장: 펼친 책과 월계관, 아래 작은 성전 */
    pyeonggangSeal: function (col) {
      var k = readable(c(col, 0, "#231F20"));
      var s = path("M50 15 L71 22 L71 44 C71 57 62 66 50 72 C38 66 29 57 29 44 L29 22 Z", k, 2.2);
      /* 월계관 — 좌우 잎 5장씩 */
      for (var i = 0; i < 5; i++) {
        var y = 30 + i * 8;
        s += ellipse(21 - i * 0.6, y, 4.4, 1.9, k, 1.2, -28);
        s += ellipse(79 + i * 0.6, y, 4.4, 1.9, k, 1.2, 28);
      }
      s += path("M18 26 C14 38 15 52 21 62", k, 1.1);
      s += path("M82 26 C86 38 85 52 79 62", k, 1.1);
      /* 펼친 책 */
      s += path("M50 49 C45 45 39 44 35 46 L35 60 C39 58 45 59 50 62 C55 59 61 58 65 60 L65 46 C61 44 55 45 50 49 Z", k, 1.8);
      s += line(50, 49, 50, 62, k, 1.2);
      s += line(35, 58, 47, 61, k, 0.9, ' opacity=".6"');
      s += line(65, 58, 53, 61, k, 0.9, ' opacity=".6"');
      /* 아래 작은 성전 */
      s += '<rect x="42" y="78" width="16" height="9" fill="none" stroke="' + k + '" stroke-width="1.4"></rect>';
      s += path("M40 78 L50 71 L60 78", k, 1.4);
      s += line(50, 71, 50, 66, k, 1.4);
      return s;
    },

    /* 서울성락교회(베뢰아) — 붉은 봉·11권의 책·푸른 봉이 만드는 펼친 두루마리 */
    sungrakScroll: function (col) {
      var red = c(col, 0, "#C2185B"), blue = c(col, 1, "#2E6DA4");
      var palette = ["#C2185B", "#2E6DA4", "#4F9DA6", "#B9AE9A", "#6FA84A", "#8A8B3A",
        "#9AA0A6", "#E08A2E", "#C9A227", "#F2C230", "#D98B6A", "#3F7FBF"];
      var s = "";
      /* 두루마리 선 — 왼쪽 */
      s += line(6, 12, 30, 58, red, 1.2, ' opacity=".85"');
      s += line(10, 24, 32, 60, red, 1, ' opacity=".5"');
      s += line(14, 34, 30, 62, red, 1, ' opacity=".5"');
      /* 책등 13 — 왼쪽에서 아래로 내려갔다가 오른쪽으로 올라간다 */
      var books = [
        [24, 34, 7, 32, -32], [30, 38, 6.5, 28, -24], [35, 43, 6, 25, -16],
        [39, 49, 5.5, 22, -8], [43, 55, 5.5, 20, 0], [46, 61, 5, 19, 8],
        [49, 67, 4.6, 17, 14], [52, 71, 4.2, 15, 20], [55, 74, 3.8, 13, 26],
        [58, 77, 3.4, 11, 32], [61, 74, 4, 13, 38]
      ];
      books.forEach(function (b, i) {
        var fill = palette[i % palette.length];
        s += '<rect x="' + f(b[0] - b[2] / 2) + '" y="' + f(b[1] - b[3] / 2) + '" width="' + b[2] + '" height="' + b[3] +
          '" fill="' + fill + '" opacity=".92" transform="rotate(' + b[4] + " " + b[0] + " " + b[1] + ')"></rect>';
      });
      /* 푸른 봉 */
      s += '<rect x="69" y="52" width="7" height="34" fill="' + blue + '" transform="rotate(44 72.5 69)"></rect>';
      /* 두루마리 선 — 오른쪽 */
      s += line(64, 84, 78, 46, red, 1.2, ' opacity=".85"');
      s += line(70, 86, 82, 54, red, 1, ' opacity=".5"');
      return s;
    },

    /* 사랑하는교회(큰믿음교회) — 하트 안의 십자가 */
    heartCross: function (col) {
      var pink = c(col, 0, "#EF4378");
      var s = path("M50 86 C22 66 12 48 22 35 C31 24 45 28 50 41 C55 28 69 24 78 35 C88 48 78 66 50 86 Z", pink, 0, pink);
      s += '<rect x="47.6" y="36" width="4.8" height="30" rx=".6" fill="#ffffff"></rect>';
      s += '<rect x="38.6" y="45" width="22.8" height="4.8" rx=".6" fill="#ffffff"></rect>';
      return s;
    }
  };

  var api = {
    art: ART,
    render: function (mark, size, cls) {
      var fn = ART[mark && mark.art] || ART.none;
      var colors = (mark && mark.colors || []).map(function (x) { return x.hex; });
      var label = ((mark && mark.label) || "표식") + " — " + ((mark && mark.structure) || "구조 도식");
      return '<svg class="' + (cls || "sym-art") + '" viewBox="0 0 100 100" width="' + (size || 96) +
        '" height="' + (size || 96) + '" role="img" aria-label="' + escapeAttr(label) + '">' +
        "<title>" + escapeText(label) + "</title>" + fn(colors) + "</svg>";
    }
  };

  function escapeText(s) {
    return String(s).replace(/[&<>]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]; });
  }
  function escapeAttr(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SymbolArt = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
