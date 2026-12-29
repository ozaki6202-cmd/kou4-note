"use strict";

// 数値を毎回変えて出題する計算問題。
// 各 make() は {q, correct, wrongs[3], exp, lesson} を返します。

const pick = (a) => a[Math.floor(Math.random() * a.length)];

function shuffle(a) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

// 正答と重ならない誤答を3つ作る
function numberChoices(answer, unit, candidates) {
  const set = new Set();
  for (const c of candidates) if (c > 0 && c !== answer) set.add(c);
  for (let d = 1; set.size < 3; d++) set.add(answer + d);
  return {
    correct: `${answer}${unit}`,
    wrongs: shuffle([...set]).slice(0, 3).map((v) => `${v}${unit}`),
  };
}

// 感知面積 [㎡]: [耐火4m未満, その他4m未満, 耐火4m以上8m未満, その他4m以上8m未満]
const COVERAGE = [
  { name: "差動式スポット型1種", area: [90, 50, 45, 30] },
  { name: "差動式スポット型2種", area: [70, 40, 35, 25] },
  { name: "定温式スポット型特種", area: [70, 40, 35, 25] },
  { name: "定温式スポット型1種", area: [60, 30, 30, 15] },
  { name: "定温式スポット型2種", area: [20, 15, 0, 0] },
];

const GENERATORS = [
  {
    id: "g-heat-count",
    subject: "practical",
    title: "熱感知器の設置個数",
    make() {
      const type = pick(COVERAGE);
      const fire = pick([true, false]);
      const high = type.area[2] > 0 && pick([true, false]);
      const cov = type.area[(high ? 2 : 0) + (fire ? 0 : 1)];
      const height = high ? pick([4.5, 5, 6, 7]) : pick([2.5, 3, 3.5]);
      const area = Math.floor(cov * (1.2 + Math.random() * 5));
      const n = Math.ceil(area / cov);
      return {
        q: `${fire ? "耐火構造" : "耐火構造でない建物"}、取付け面の高さ${height}m、床面積${area}㎡の1つの感知区域に、${type.name}を設ける。必要な最少個数はどれか。`,
        ...numberChoices(n, "個", [n - 1, n + 1, n + 2, Math.floor(area / (cov * 2))]),
        exp: `この条件の感知面積は${cov}㎡。${area}÷${cov}＝${(area / cov).toFixed(2)}を切り上げて${n}個です。`,
        lesson: "coverage",
      };
    },
  },
  {
    id: "g-smoke-count",
    subject: "practical",
    title: "煙感知器の設置個数",
    make() {
      const high = pick([true, false]);
      const cov = high ? 75 : 150;
      const height = high ? pick([4.5, 6, 10, 12]) : pick([2.5, 3, 3.5]);
      const area = Math.floor(cov * (1.2 + Math.random() * 3));
      const n = Math.ceil(area / cov);
      return {
        q: `取付け面の高さ${height}m、床面積${area}㎡の居室（1つの感知区域）に、光電式スポット型2種を設ける。必要な最少個数はどれか。`,
        ...numberChoices(n, "個", [n - 1, n + 1, n + 2]),
        exp: `2種の感知面積は4m未満が150㎡、4m以上15m未満が75㎡。${area}÷${cov}を切り上げて${n}個です。`,
        lesson: "coverage",
      };
    },
  },
  {
    id: "g-zone",
    subject: "practical",
    title: "警戒区域の数",
    make() {
      const w = pick([10, 15, 20, 25, 30]);
      const len = pick([30, 40, 45, 60, 70, 80, 110, 120]);
      const area = w * len;
      const byArea = Math.ceil(area / 600);
      const bySide = Math.ceil(len / 50);
      const n = Math.max(byArea, bySide);
      return {
        q: `ある階が ${len}m×${w}m の長方形（床面積${area}㎡）である。内部は見通せず、光電式分離型は使わない。この階の警戒区域の最少数はどれか（階段などは除く）。`,
        ...numberChoices(n, "区域", [n - 1, n + 1, n + 2, byArea, bySide]),
        exp: `面積の条件：${area}÷600を切り上げて${byArea}区域。長さの条件：${len}÷50を切り上げて${bySide}区域。両方を満たすので大きい方の${n}区域です。`,
        lesson: "zone",
      };
    },
  },
  {
    id: "g-corridor",
    subject: "practical",
    title: "廊下の煙感知器",
    make() {
      const cls = pick([{ name: "2種", d: 30 }, { name: "3種", d: 20 }]);
      const len = pick([25, 35, 45, 55, 65, 75, 85, 95]);
      const n = Math.ceil(len / cls.d);
      return {
        q: `歩行距離${len}mのまっすぐな廊下に、煙感知器（${cls.name}）を設ける。必要な最少個数はどれか。`,
        ...numberChoices(n, "個", [n - 1, n + 1, n + 2]),
        exp: `${cls.name}は歩行距離${cls.d}mにつき1個以上。${len}÷${cls.d}を切り上げて${n}個です。`,
        lesson: "smoke",
      };
    },
  },
  {
    id: "g-resistance",
    subject: "basic",
    title: "合成抵抗の計算",
    make() {
      // 並列の答えが整数になる組合せ
      const [a, b] = pick([[6, 3], [12, 4], [12, 6], [20, 5], [30, 20], [60, 30], [40, 10], [24, 8]]);
      const parallel = pick([true, false]);
      const p = (a * b) / (a + b);
      const n = parallel ? p : a + b;
      return {
        q: `${a}Ωと${b}Ωの抵抗を${parallel ? "並列" : "直列"}に接続した。合成抵抗はどれか。`,
        ...numberChoices(n, "Ω", [parallel ? a + b : p, a - b, (a + b) / 2, n * 2]),
        exp: parallel
          ? `並列は和分の積：(${a}×${b})÷(${a}＋${b})＝${n}Ω。`
          : `直列は足し算：${a}＋${b}＝${n}Ω。`,
        lesson: "ohm",
      };
    },
  },
  {
    id: "g-power",
    subject: "basic",
    title: "電流・電力の計算",
    make() {
      const i = pick([2, 3, 4, 5]);
      const r = pick([5, 10, 20, 25]);
      const v = i * r;
      const power = pick([true, false]);
      const n = power ? v * i : i;
      return {
        q: `${r}Ωの抵抗に${v}Vの直流電圧を加えた。${power ? "消費電力" : "流れる電流"}はどれか。`,
        ...numberChoices(n, power ? "W" : "A", power ? [v * r, v, n * 2, r * i * 2] : [v * r, i * 2, i + 3, r]),
        exp: power
          ? `I＝${v}÷${r}＝${i}A。P＝V×I＝${v}×${i}＝${n}W。`
          : `I＝V÷R＝${v}÷${r}＝${i}A。`,
        lesson: "ohm",
      };
    },
  },
];
