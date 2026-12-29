"use strict";

// 通信はしません。学習記録はこの端末の localStorage にだけ保存します。
// 画面は DOM API と textContent だけで組み立てます（HTML文字列は使いません）。

const STORE_KEY = "kou4-study-v1";
const INTERVALS = [0, 1, 3, 7, 14, 30]; // 正解を重ねるほど復習間隔を延ばす（日）
const app = document.getElementById("app");

// ---- 問題の一覧 ----
const QUESTIONS = new Map();
for (const [subject, list] of Object.entries(BANK)) {
  list.forEach((row) => {
    const [lesson, q, correct, w1, w2, w3, exp, figure] = row;
    const id = `${subject}:${hash(q + correct)}`;
    QUESTIONS.set(id, { id, subject, lesson, q, correct, wrongs: [w1, w2, w3], exp, figure });
  });
}
for (const g of GENERATORS) QUESTIONS.set(g.id, { id: g.id, subject: g.subject, generator: g });

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function instantiate(id) {
  const base = QUESTIONS.get(id);
  return base.generator ? { id, subject: base.subject, ...base.generator.make() } : base;
}

// ---- 学習記録 ----
function today(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 読み込んだデータは、知っている問題IDと正しい型だけを取り込む
function sanitize(raw) {
  const out = { items: {}, days: {}, mocks: [] };
  if (!raw || typeof raw !== "object") return out;
  const count = (v) => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : 0);
  const date = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  for (const id of QUESTIONS.keys()) {
    const s = raw.items && raw.items[id];
    if (!s || !date(s.due)) continue;
    out.items[id] = { seen: count(s.seen), ok: count(s.ok), box: Math.min(count(s.box), 5), due: s.due, last: s.last === true };
  }
  for (const [k, v] of Object.entries(raw.days || {})) if (date(k)) out.days[k] = count(v);
  for (const m of Array.isArray(raw.mocks) ? raw.mocks.slice(-20) : []) {
    if (m && date(m.date)) out.mocks.push({ date: m.date, score: count(m.score), total: count(m.total), passed: m.passed === true });
  }
  return out;
}

function load() {
  try {
    return sanitize(JSON.parse(localStorage.getItem(STORE_KEY)));
  } catch {
    return sanitize(null);
  }
}

let state = load();

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    alert("学習記録を保存できませんでした。ブラウザーの設定（プライベートモードなど）を確認してください。");
  }
}

function record(id, ok) {
  const s = state.items[id] || { seen: 0, ok: 0, box: 0, due: today(), last: false };
  s.seen++;
  if (ok) s.ok++;
  s.box = ok ? Math.min(s.box + 1, 5) : 0;
  s.due = today(INTERVALS[s.box]);
  s.last = ok;
  state.items[id] = s;
  state.days[today()] = (state.days[today()] || 0) + 1;
  save();
}

const dueIds = () => Object.keys(state.items).filter((id) => state.items[id].due <= today());
const weakIds = () => Object.keys(state.items).filter((id) => !state.items[id].last);

function subjectStats(subject) {
  let seen = 0, ok = 0, total = 0, tried = 0;
  for (const q of QUESTIONS.values()) {
    if (q.subject !== subject) continue;
    total++;
    const s = state.items[q.id];
    if (s) { tried++; seen += s.seen; ok += s.ok; }
  }
  return { total, tried, seen, rate: seen ? Math.round((ok / seen) * 100) : null };
}

// ---- 画面部品 ----
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "onclick") node.addEventListener("click", v);
    else if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : String(c));
  }
  return node;
}

const button = (label, onclick, cls = "") => el("button", { type: "button", class: cls, onclick }, label);
const figure = (name, alt) => el("img", { src: `img/${name}.svg`, alt, class: "figure" });

function show(...nodes) {
  app.replaceChildren(...nodes.flat().filter(Boolean));
  window.scrollTo(0, 0);
}

function table(rows) {
  return el("div", { class: "table-wrap" },
    el("table", {}, rows.map((r, i) => el("tr", {}, r.map((c) => el(i ? "td" : "th", {}, c))))));
}

function lessonBody(l) {
  return [
    el("h2", {}, l.title),
    l.fig && figure(l.fig, `${l.title}の図解`),
    el("ul", {}, l.points.map((p) => el("li", {}, p))),
    l.table && table(l.table),
  ].filter(Boolean);
}

// ---- 深掘り ----
// 同じ内容の類題。未挑戦や定着していない問題を先に選ぶ
function similarIds(q, n = 3) {
  const same = [...QUESTIONS.values()].filter((o) => o.lesson === q.lesson && o.id !== q.id && !o.generator);
  // 類題は固定問題から選ぶ（計算問題は解き直すたびに数値が変わる）
  return prioritize(same.map((o) => o.id)).slice(0, n);
}

// value: 利用者が選んだ答え（分からない場合は null）
function deepDive(q, value, onSimilar) {
  const lesson = LESSONS.find((l) => l.id === q.lesson);
  const deep = DEEP[q.lesson];
  const list = (title, items) => [el("h3", {}, title), el("ul", {}, items.map((t) => el("li", {}, t)))];
  // 選んだ誤答が正答になる、同じ内容の問題（混同の手がかり）
  const mixedUp = value === null || value === undefined ? [] : [...QUESTIONS.values()]
    .filter((o) => o.lesson === q.lesson && o.id !== q.id && o.correct === value).slice(0, 2);
  const similar = similarIds(q);
  return el("div", { class: "deep" },
    mixedUp.length ? [el("h3", {}, "何と取り違えたか"),
      el("p", {}, `選んだ「${value}」は、次の問題の答えです。違いを比べてください。`),
      mixedUp.map((o) => el("p", { class: "explain" }, `${o.q} → ${o.correct}`))] : null,
    deep ? [list("理由から理解する", deep.why), list("まちがえやすい点", deep.trap),
      el("h3", {}, "覚え方"), el("p", { class: "memo" }, deep.memo)] : null,
    lesson ? [el("h3", {}, "図解"), lessonBody(lesson)] : null,
    similar.length ? button(`類題で確認する（${similar.length}問）`, () => onSimilar(similar), "primary") : null);
}

// ボタンを押すと、その場で深掘りを開く
function deepButton(q, value, onSimilar) {
  const box = el("div", {});
  const open = button("この問題を深掘りする", () => { box.append(deepDive(q, value, onSimilar)); open.remove(); });
  return [open, box];
}

function weakPage() {
  const ids = weakIds();
  const groups = LESSONS.map((l) => ({ l, ids: ids.filter((id) => QUESTIONS.get(id).lesson === l.id) }))
    .filter((g) => g.ids.length).sort((a, b) => b.ids.length - a.ids.length);
  const calc = ids.filter((id) => QUESTIONS.get(id).generator);
  show(el("section", { class: "card" },
    el("h2", {}, "まちがえた問題の深掘り"),
    el("p", {}, ids.length ? "直近でまちがえた問題を、内容ごとにまとめています。正解すると一覧から消えます。" : "今は、まちがえた問題はありません。"),
    groups.map((g) => el("details", {},
      el("summary", {}, `${g.l.title}（${g.ids.length}問）`),
      g.ids.map((id) => {
        const q = QUESTIONS.get(id);
        return el("div", { class: "weak-item" },
          el("p", { class: "question" }, q.q),
          el("p", {}, `正しい答え：${q.correct}`),
          el("p", { class: "explain" }, q.exp),
          deepButton(q, null, (list) => startQuiz(list, `類題：${g.l.title}`)));
      }),
      button("この内容を解き直す", () => startQuiz(shuffle(g.ids), g.l.title), "primary"))),
    calc.length ? button(`計算問題を解き直す（${calc.length}種類）`, () => startQuiz(shuffle(calc), "計算問題の解き直し"), "primary") : null,
    button("ホームへ", home)));
}

// ---- ホーム ----
function home() {
  const due = dueIds().length;
  const weak = weakIds().length;
  const stats = Object.keys(SUBJECTS).map((k) => ({ k, ...subjectStats(k) }));
  const worst = stats.filter((s) => s.rate !== null && s.rate < 70).sort((a, b) => a.rate - b.rate)[0];

  show(
    el("section", { class: "card" },
      el("p", {}, `今日解いた数：${state.days[today()] || 0}問`),
      button("すきま時間 5問", () => startQuiz(mixed(5), "すきま時間 5問"), "primary"),
      button(`今日の復習（${due}問）`, () => startQuiz(shuffle(dueIds()).slice(0, 20), "今日の復習")),
      button(`まちがえた問題（${weak}問）`, () => startQuiz(shuffle(weakIds()).slice(0, 20), "まちがえた問題")),
      button("まちがえた内容を深掘り", weakPage),
    ),
    worst && el("section", { class: "card warn" },
      el("p", {}, `理解不足の可能性：${SUBJECTS[worst.k].name}（正答率${worst.rate}%）`),
      button("この分野を練習する", () => practice(worst.k))),
    el("section", { class: "card" },
      el("h2", {}, "分野別の練習"),
      stats.map((s) => el("button", { type: "button", class: "row", onclick: () => practice(s.k) },
        el("span", {}, SUBJECTS[s.k].name),
        el("small", {}, `${s.tried}/${s.total}問・${s.rate === null ? "未挑戦" : `正答率${s.rate}%`}`),
        el("progress", { max: String(s.total), value: String(s.tried) })))),
  );
}

// 未挑戦を優先し、次に定着していない問題を出す
function prioritize(ids) {
  const rank = (id) => (state.items[id] ? state.items[id].box + 1 : 0);
  return shuffle(ids).sort((a, b) => rank(a) - rank(b));
}

function idsOf(subject) {
  return [...QUESTIONS.values()].filter((q) => q.subject === subject).map((q) => q.id);
}

function mixed(n) {
  return shuffle(prioritize([...QUESTIONS.keys()]).slice(0, n * 3)).slice(0, n);
}

function practice(subject) {
  startQuiz(prioritize(idsOf(subject)).slice(0, 10), SUBJECTS[subject].name);
}

// ---- 出題と判定 ----
function startQuiz(ids, title, mock = false) {
  if (!ids.length) {
    show(el("section", { class: "card" }, el("p", {}, "対象の問題はまだありません。"), button("ホームへ", home, "primary")));
    return;
  }
  const session = { title, mock, list: ids.map(instantiate), index: 0, answers: [] };
  ask(session);
}

function ask(session) {
  const q = session.list[session.index];
  const choices = shuffle([q.correct, ...q.wrongs]);
  const result = el("div", { "aria-live": "polite" });
  const buttons = choices.map((c, i) => button(`${i + 1}. ${c}`, () => answer(c), "choice"));
  const unsure = button("分からない（解説を見る）", () => answer(null), "link");
  let done = false;

  function next() {
    session.index++;
    if (session.index < session.list.length) ask(session);
    else finish(session);
  }

  function answer(value) {
    if (done) return;
    done = true;
    const ok = value === q.correct;
    session.answers.push({ q, ok, value });
    record(q.id, ok);
    if (session.mock) return next();

    buttons.forEach((b, i) => {
      b.disabled = true;
      if (choices[i] === q.correct) b.classList.add("correct");
      else if (choices[i] === value) b.classList.add("wrong");
    });
    unsure.remove();
    const lesson = LESSONS.find((l) => l.id === q.lesson);
    const detail = el("div", {});
    result.append(
      el("p", { class: ok ? "verdict ok" : "verdict ng" }, ok ? "○ 正解" : "× 不正解"),
      el("p", {}, `正しい答え：${q.correct}`),
      el("p", { class: "explain" }, q.exp),
    );
    if (!ok) {
      // 類題は今の出題の直後に差し込み、続きの問題は失わない
      result.append(...deepButton(q, value, (ids) => {
        const rest = session.list.slice(session.index + 1).filter((o) => !ids.includes(o.id));
        session.list.splice(session.index + 1, Infinity, ...ids.map(instantiate), ...rest);
        next();
      }));
    } else if (lesson) {
      const open = button("図解でくわしく見る", () => { detail.append(...lessonBody(lesson)); open.remove(); });
      result.append(open, detail);
    }
    result.append(button(session.index + 1 < session.list.length ? "次の問題へ" : "結果を見る", next, "primary"));
    result.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  show(
    el("section", { class: "card" },
      el("p", { class: "meta" }, `${session.title}　${session.index + 1}/${session.list.length}　${SUBJECTS[q.subject].name}`),
      el("p", { class: "question" }, q.q),
      q.figure && figure(q.figure, "問題の図"),
      buttons, unsure, result,
      button("中断してホームへ", home, "link")),
  );
}

function finish(session) {
  const total = session.answers.length;
  const score = session.answers.filter((a) => a.ok).length;
  const nodes = [el("h2", {}, `結果：${score}/${total}問正解`)];

  if (session.mock) {
    let passed = score / total >= 0.6;
    const rows = [["科目", "正解", "正答率"]];
    for (const [key, name] of Object.entries(GROUPS)) {
      const part = session.answers.filter((a) => SUBJECTS[a.q.subject].group === key);
      const ok = part.filter((a) => a.ok).length;
      if (ok / part.length < 0.4) passed = false;
      rows.push([name, `${ok}/${part.length}`, `${Math.round((ok / part.length) * 100)}%`]);
    }
    state.mocks.push({ date: today(), score, total, passed });
    state.mocks = state.mocks.slice(-20);
    save();
    nodes.push(el("p", { class: passed ? "verdict ok" : "verdict ng" }, passed ? "筆記の合格基準に到達" : "筆記の合格基準に未到達"), table(rows),
      el("p", { class: "meta" }, "基準：各科目40%以上かつ全体60%以上（実技は別）"));
  }

  const wrong = session.answers.filter((a) => !a.ok);
  if (wrong.length) {
    nodes.push(el("h2", {}, "まちがえた問題の解説"));
    for (const a of wrong) {
      nodes.push(el("details", {},
        el("summary", {}, a.q.q),
        el("p", {}, `あなたの答え：${a.value === null ? "分からない" : a.value}`),
        el("p", {}, `正しい答え：${a.q.correct}`),
        el("p", { class: "explain" }, a.q.exp),
        deepButton(a.q, a.value, (ids) => startQuiz(ids, "類題"))));
    }
  }
  nodes.push(button("ホームへ", home, "primary"));
  show(el("section", { class: "card" }, nodes));
}

// ---- 模擬試験 ----
function mockPage() {
  const history = state.mocks.slice().reverse().map((m) => [m.date, `${m.score}/${m.total}`, m.passed ? "到達" : "未到達"]);
  const start = () => {
    const ids = [];
    for (const [key, s] of Object.entries(SUBJECTS)) {
      if (s.mock) ids.push(...shuffle(idsOf(key).filter((id) => !QUESTIONS.get(id).generator)).slice(0, s.mock));
    }
    startQuiz(ids, "模擬試験", true);
  };
  show(el("section", { class: "card" },
    el("h2", {}, "模擬試験（筆記45問）"),
    el("p", {}, "本番と同じ科目配分で出題します。途中で正誤は表示せず、最後にまとめて判定します。中断すると合否は記録されません。"),
    button("開始する", start, "primary"),
    history.length ? [el("h2", {}, "これまでの結果"), table([["日付", "得点", "合格基準"], ...history])] : null));
}

// ---- 図解テキスト ----
function lessonList() {
  show(el("section", { class: "card" },
    el("h2", {}, "図解テキスト"),
    LESSONS.map((l) => button(l.title, () => lessonPage(l), "row"))));
}

function lessonPage(l) {
  const related = [...QUESTIONS.values()].filter((q) => q.lesson === l.id).map((q) => q.id);
  show(el("section", { class: "card" },
    lessonBody(l),
    related.length ? button("この内容の問題を解く", () => startQuiz(prioritize(related).slice(0, 10), l.title), "primary") : null,
    button("一覧へ戻る", lessonList)));
}

// ---- 記録の管理 ----
function settings() {
  const message = el("p", { "aria-live": "polite" });
  const file = el("input", { type: "file", accept: "application/json,.json" });

  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: "application/json" }));
    el("a", { href: url, download: `kou4-record-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      if (f.size > 1000000) throw new Error("too large");
      const data = sanitize(JSON.parse(await f.text()));
      if (!Object.keys(data.items).length) throw new Error("no records");
      if (!confirm("今の学習記録を、読み込んだ内容で置き換えますか？")) return;
      state = data;
      save();
      message.textContent = "読み込みました。";
    } catch {
      message.textContent = "読み込めませんでした。このアプリで書き出したファイルを選んでください。";
    }
  });

  show(el("section", { class: "card" },
    el("h2", {}, "学習記録"),
    el("p", {}, "記録はこの端末の中だけに保存されます。PCとスマホの間で移すときは、書き出したファイルを読み込んでください。"),
    button("記録を書き出す", exportData, "primary"),
    el("p", {}, "記録を読み込む"), file, message,
    button("記録をすべて消す", () => {
      if (!confirm("学習記録をすべて消します。元に戻せません。よろしいですか？")) return;
      state = sanitize(null);
      save();
      message.textContent = "消去しました。";
    }, "danger")),
  el("section", { class: "card" },
    el("h2", {}, "ご利用上の注意"),
    el("p", {}, "個人の学習用の非公式アプリです。試験実施機関などとは関係ありません。問題と解説はオリジナルですが、誤りや法令改正の可能性があるため、最新の法令や市販の教材でも確認してください。")));
}

// ---- 起動 ----
if (window.top !== window.self) {
  // 他サイトの枠内に埋め込まれた場合は操作させない（クリックジャッキング対策）
  app.textContent = "このアプリは埋め込み表示に対応していません。";
} else {
  const tabs = { "nav-home": home, "nav-lessons": lessonList, "nav-mock": mockPage, "nav-data": settings };
  for (const [id, fn] of Object.entries(tabs)) document.getElementById(id).addEventListener("click", fn);
  home();
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js");
  }
}
