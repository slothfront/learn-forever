/** LEARN FOREVER（世界の教養のカードを覚えるアプリ・旧仮名RECALL）の受け口 v1（2026-11-28）
 *  アプリ→このGASへ POST（Content-Type: text/plain）で {action, key, ...} を送る。PRACTICE NOTE と同じ形。
 *  - data  ：Drive「ポッドキャスト/教養音声原稿」の kyoyo_cards_*.json をまとめて返す（絵・音声のURLつき）
 *  - ep    ：その回の本文（kyoyo_episodes_*.json から1回分）
 *  - pull  ：Googleに残した復習の記録を返す
 *  - push  ：アプリの記録を受け取り、Googleの記録と合わせて残す（合わせた結果を返す）＋ recall_summary.json を書く
 *  合言葉＝スクリプトプロパティ RECALL_KEY（sub-brainには書かない）。記録の置き場＝同じフォルダの recall_state.json */
const CARDS_FOLDER_ID = '1cAgpo5lPQfu0lfZuruNCpOezdG1yUDjR';   // ポッドキャスト/教養音声原稿
const AUDIO_FOLDER_ID = '1JMwekcEkAp8zKSHSuUcBdTOBP7SDOtUc';   // ポッドキャスト/教養音声
const STATE_FILE = 'recall_state.json';
const SUMMARY_FILE = 'recall_summary.json';
const TZ = 'Asia/Tokyo';

function doGet() {
  return out_({ ok: true, app: 'LEARN FOREVER', v: 1 });   // 生きているかの確かめだけ（中身は返さない）
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad request' }); }
  const key = PropertiesService.getScriptProperties().getProperty('RECALL_KEY');
  if (!key) return out_({ ok: false, error: 'RECALL_KEY is not set' });
  if (req.key !== key) return out_({ ok: false, error: 'key' });
  try {
    if (req.action === 'data') return out_(dataAll_());
    if (req.action === 'ep') return out_(episode_(Number(req.n)));
    if (req.action === 'pull') return out_({ ok: true, state: readJson_(STATE_FILE) });
    if (req.action === 'push') return out_(push_(req.state || {}));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: String(err).slice(0, 200) });
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function folder_() { return DriveApp.getFolderById(CARDS_FOLDER_ID); }

// フォルダの中で名前が prefix で始まり .json で終わるものを、名前の順に（後のファイルが同じidを上書き）
function jsonFiles_(prefix) {
  const it = folder_().getFiles(), list = [];
  while (it.hasNext()) {
    const f = it.next();
    const n = f.getName();
    if (n.indexOf(prefix) === 0 && /\.json$/.test(n) && !f.isTrashed()) list.push(f);
  }
  list.sort(function (a, b) { return a.getName() < b.getName() ? -1 : a.getName() > b.getName() ? 1 : (a.getLastUpdated() - b.getLastUpdated()); });
  return list;
}

function readJson_(name) {
  const it = folder_().getFilesByName(name);
  var best = null;
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed() && (!best || f.getLastUpdated() > best.getLastUpdated())) best = f; }
  return best ? JSON.parse(best.getBlob().getDataAsString('UTF-8')) : null;
}

function writeJson_(name, obj) {
  const it = folder_().getFilesByName(name), text = JSON.stringify(obj);
  if (it.hasNext()) { it.next().setContent(text); return; }
  folder_().createFile(name, text, 'application/json');
}

// 名前→公開URL（リンクを知っている人だけ見られる）。絵は縮小版、音声はダウンロードのURL
function fileUrl_(folder, name, kind) {
  const it = folder.getFilesByName(name);
  if (!it.hasNext()) return '';
  const f = it.next();
  try {
    if (f.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) { /* 共有を変えられないときは、そのままURLだけ返す */ }
  return kind === 'img' ? 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w960'
                        : 'https://drive.google.com/uc?export=download&id=' + f.getId();
}

function dataAll_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('data');
  if (hit) return JSON.parse(hit);
  const cards = {}, eps = {};
  jsonFiles_('kyoyo_cards_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (c) { cards[c.id] = c; });
  });
  jsonFiles_('kyoyo_episodes_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (e) {
      eps[e.ep] = { ep: e.ep, date: e.date, title: e.title, field: e.field, img: e.img, credit: e.credit };
    });
  });
  const imgUrl = {}, audio = DriveApp.getFolderById(AUDIO_FOLDER_ID), cf = folder_();
  const list = Object.keys(cards).map(function (k) { return cards[k]; });
  list.forEach(function (c) {
    if (c.img && !(c.img in imgUrl)) imgUrl[c.img] = fileUrl_(cf, c.img, 'img');
    c.imgUrl = c.img ? imgUrl[c.img] : '';
  });
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const epList = Object.keys(eps).map(function (k) {
    const e = eps[k];
    if (e.img && !(e.img in imgUrl)) imgUrl[e.img] = fileUrl_(cf, e.img, 'img');
    e.imgUrl = e.img ? imgUrl[e.img] : '';
    // 放送日を過ぎた回だけ音声のURLを付ける（教養音声のGASが作る kyoyo_YYYYMMDD.wav）
    e.audio = e.date <= today ? fileUrl_(audio, 'kyoyo_' + e.date.replace(/-/g, '') + '.wav', 'audio') : '';
    return e;
  }).sort(function (a, b) { return a.ep - b.ep; });
  const res = { ok: true, cards: list, eps: epList, at: new Date().toISOString() };
  try { cache.put('data', JSON.stringify(res), 600); } catch (e) {}   // 10分は同じ答えを返す（大きすぎるときは入れない）
  return res;
}

function episode_(n) {
  var hit = null;
  jsonFiles_('kyoyo_episodes_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (e) { if (e.ep === n) hit = e; });
  });
  return hit ? { ok: true, ep: { ep: hit.ep, text: hit.text } } : { ok: false, error: 'no episode' };
}

// ---- 記録を合わせる（アプリの mergeState_ と同じ決まり） ----
// cards＝最後に答えた方／log＝和（id＋時刻で重ならない）／flags・mine＝印や作った時刻の新しい方／minedel＝消したカード
function mergeState_(a, b) {
  a = a || {}; b = b || {};
  const out = { cards: {}, log: [], flags: {}, mine: {}, minedel: {} };
  [a.cards || {}, b.cards || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) {
      const x = m[id], y = out.cards[id];
      if (!y || String(x.last_review || '') > String(y.last_review || '')) out.cards[id] = x;
    });
  });
  const seen = {};
  (a.log || []).concat(b.log || []).forEach(function (l) {
    const k = l.id + '|' + l.t + '|' + (l.retry ? 1 : 0);
    if (!seen[k]) { seen[k] = 1; out.log.push(l); }
  });
  out.log.sort(function (x, y) { return x.t < y.t ? -1 : x.t > y.t ? 1 : 0; });
  [a.flags || {}, b.flags || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { const x = m[id]; if (!out.flags[id] || x.t > out.flags[id].t) out.flags[id] = x; });
  });
  [a.minedel || {}, b.minedel || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { out.minedel[id] = Math.max(out.minedel[id] || 0, m[id]); });
  });
  [a.mine || {}, b.mine || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { const x = m[id]; if (!out.minedel[id] && (!out.mine[id] || (x.t || 0) > (out.mine[id].t || 0))) out.mine[id] = x; });
  });
  Object.keys(out.minedel).forEach(function (id) { delete out.cards[id]; delete out.flags[id]; });
  return out;
}

function push_(incoming) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const merged = mergeState_(readJson_(STATE_FILE), incoming);
    merged.updated = new Date().toISOString();
    writeJson_(STATE_FILE, merged);
    writeJson_(SUMMARY_FILE, summary_(merged));
    return { ok: true, state: merged };
  } finally {
    lock.releaseLock();
  }
}

// 定期実行（番組の「苦手なカードからの1問」・朝のブリーフィングの枚数）が読むまとめ。カードの中身は番組の原稿から引ける id だけ
function summary_(s) {
  const now = new Date(), today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const end = new Date(today + 'T23:59:59+09:00');
  const lapses = {}, lastNg = {};
  (s.log || []).forEach(function (l) { if (!l.retry && !l.ok) { lapses[l.id] = (lapses[l.id] || 0) + 1; lastNg[l.id] = l.t; } });
  const ids = Object.keys(s.cards || {});
  const due = ids.filter(function (id) { return new Date(s.cards[id].due) <= end; });
  const weak = Object.keys(lapses).filter(function (id) { return lapses[id] >= 2 && s.cards[id]; })
    .sort(function (x, y) { return lapses[y] - lapses[x] || (lastNg[y] > lastNg[x] ? 1 : -1); }).slice(0, 20)
    .map(function (id) { return { id: id, lapses: lapses[id], last_forgot: lastNg[id] }; });
  const flags = Object.keys(s.flags || {}).filter(function (id) { return s.flags[id].on; });
  const days = {};
  (s.log || []).forEach(function (l) { if (!l.retry) days[Utilities.formatDate(new Date(l.t), TZ, 'yyyy-MM-dd')] = 1; });
  return { updated: s.updated, today: today, due_today: due.length, learned: ids.length, weak: weak, flags: flags,
           reviewed_days: Object.keys(days).sort().slice(-60) };
}
