/** LEARN FOREVER（世界の教養のカードを覚えるアプリ・旧仮名RECALL）の受け口 v7（2026-12-31・まとめづくりを保存のロックの外へ・sum）／v6（2026-12-26・取り消した答え undone）／v5（2026-12-23・AUTODIDACTの4択と語彙 adcards_*.json）／v4（2026-11-29・英単語の絵 wordpic_*.json）
 *  アプリ→このGASへ POST（Content-Type: text/plain）で {action, key, ...} を送る。PRACTICE NOTE と同じ形。
 *  - data  ：Drive「ポッドキャスト/教養音声原稿」の kyoyo_cards_*.json をまとめて返す（絵・音声のURLつき）
 *            ＋ カード1枚ごとの絵（cardpic_*.json＝[{id, img, credit}]。front＝表にも出す印を付けて返す・2026-12-23）
 *            ＋ ad:1 で頼まれたら、AUTODIDACT（化学・物理）の合格した段階のカード（adcards_*.json）を ad に入れて返す（2026-12-23）
 *  - ep    ：その回の本文（kyoyo_episodes_*.json から1回分）
 *  - words ：英単語（同じフォルダの words_*.json。Ankiの 4000 Essential English Words から苦手な語の順に移す。本の文章なので公開リポジトリには置かない）
 *            ＋ 英単語の絵（wordpic_*.json＝[{id, img}]。毎週金曜の定期実行が「絵が欲しい」印の語に作って置く）
 *  - pull  ：Googleに残した復習の記録を返す
 *  - push  ：アプリの記録を受け取り、Googleの記録と合わせて残す（合わせた結果を返す）＋ recall_summary.json を書く
 *            later:1 が付いていたら、まとめは作らず記録だけ残してすぐ返す（アプリがあとで sum を頼む・2026-12-31）
 *  - sum   ：Googleに残した記録から recall_summary.json を作り直す（2026-12-31）
 *  合言葉＝スクリプトプロパティ RECALL_KEY（sub-brainには書かない）。記録の置き場＝同じフォルダの recall_state.json */
const CARDS_FOLDER_ID = '1cAgpo5lPQfu0lfZuruNCpOezdG1yUDjR';   // ポッドキャスト/教養音声原稿
const AUDIO_FOLDER_ID = '1JMwekcEkAp8zKSHSuUcBdTOBP7SDOtUc';   // ポッドキャスト/教養音声
const AD_FOLDER_ID = '1SAxM-GanaJslFaHEnWkRFNW-8NR319vH';      // ポッドキャスト/AUTODIDACT（段階のデータと合格の記録。読むだけ）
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
    if (req.action === 'data') return out_(Object.assign({}, dataAll_(), req.ad ? { ad: adCards_() } : {}));
    if (req.action === 'ep') return out_(episode_(Number(req.n)));
    if (req.action === 'words') return out_(words_(!!req.pool));
    if (req.action === 'pull') return out_({ ok: true, state: readJson_(STATE_FILE) });
    if (req.action === 'push') return out_(push_(req.state || {}, !!req.later));
    if (req.action === 'sum') return out_(sum_());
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
  const own = cardPicUrls_(cf, list);
  list.forEach(function (c) {
    const p = own[c.id];
    if (p) { c.img = p.img; c.imgUrl = p.url; c.credit = p.credit || ''; c.front = true; return; }   // 1枚ごとの絵＝表にも裏にも出す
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
  const res = { ok: true, cards: list, eps: epList, at: new Date().toISOString(), wordsAt: wordsStamp_() };
  try { cache.put('data', JSON.stringify(res), 600); } catch (e) {}   // 10分は同じ答えを返す（大きすぎるときは入れない）
  return res;
}

// 教養のカード1枚ごとの絵（2026-12-23 本人「英単語以外はカードの表に絵、写真を…一枚ずつ内容にあった内容の」）。
// 絵の名前は日付つきで使い回さない（作り直しは別の名前）ので、ファイルIDをスクリプトプロパティに覚えておき、次からDriveを探さない。
// 初めての絵を探すのは1回20秒まで（残りは次に開いたとき。それまでは回の絵を裏にだけ出す）
function cardPicUrls_(cf, list) {
  const pic = {}, out = {}, fresh = {};
  jsonFiles_('cardpic_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (p) { if (p && p.id && p.img) pic[p.id] = p; });
  });
  const props = PropertiesService.getScriptProperties(), known = props.getProperties(), t0 = Date.now();
  list.forEach(function (c) {
    const p = pic[c.id];
    if (!p) return;
    const k = 'img:' + p.img;
    if (!known[k] && Date.now() - t0 < 20000) {
      const m = /[?&]id=([^&]+)/.exec(fileUrl_(cf, p.img, 'img'));
      if (m) known[k] = fresh[k] = m[1];
    }
    if (known[k]) out[c.id] = { img: p.img, credit: p.credit, url: 'https://drive.google.com/thumbnail?id=' + known[k] + '&sz=w960' };
  });
  if (Object.keys(fresh).length) props.setProperties(fresh);   // 足すだけ（ほかのプロパティは消えない）
  return out;
}

// AUTODIDACT のカード（2026-12-23 本人 D1「合格した段階だけ」）。合格＝AUTODIDACTのGASが書く state.json の passed（チャットのテストの合格も10分以内にここに入る）。
// date＝合格した日（26時区切り）→アプリの決まりで翌日から出る。kind・stage・ch（4択のほかの選択肢）・ord（出る順）は chem.py が書いたまま。
// 読めなかったときは null（アプリは前の控えを使い続ける）。教養・英単語の受け取りは止めない
function adCards_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('ad');
  if (hit) return JSON.parse(hit);
  try {
    const best = {}, it = DriveApp.getFolderById(AD_FOLDER_ID).getFiles();
    while (it.hasNext()) {
      const f = it.next(), n = f.getName();
      if ((n === 'state.json' || /^adcards_[A-Z]\d{3}\.json$/.test(n)) && !f.isTrashed() && (!best[n] || f.getLastUpdated() > best[n].getLastUpdated())) best[n] = f;
    }
    const read = function (f) { return JSON.parse(f.getBlob().getDataAsString('UTF-8')); };
    const passed = best['state.json'] ? read(best['state.json']).passed || {} : {}, out = [];
    Object.keys(passed).sort().forEach(function (k) {
      const f = best['adcards_' + k + '.json'];
      if (!f) return;
      const date = dayOf_(passed[k]);
      read(f).forEach(function (c) { c.date = date; out.push(c); });
    });
    try { cache.put('ad', JSON.stringify(out), 600); } catch (e) {}
    return out;
  } catch (err) { console.error('ad: ' + err); return null; }
}

// 英単語のファイルが変わったかの印（アプリは印が変わったときだけ words を取り直す）
function wordsStamp_() {
  return jsonFiles_('words_').concat(jsonFiles_('wordpic_'), jsonFiles_('goro_')).map(function (f) { return f.getName() + '@' + f.getLastUpdated().getTime(); }).join(',');
}
function wordPics_() {   // id → 絵のファイル名（後のファイルが上書き）
  const pic = {};
  jsonFiles_('wordpic_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (p) { if (p && p.id && p.img) pic[p.id] = p.img; });
  });
  return pic;
}
// ゴロ（2026-12-09 本人「最終手段はゴロで覚える」）。goro_*.json＝[{id, goro}]（毎朝の自動が書く・後のファイルが上書き）
function wordGoros_() {
  const g = {};
  jsonFiles_('goro_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (p) { if (p && p.id && p.goro) g[p.id] = String(p.goro); });
  });
  return g;
}
function wordsList_() {
  const byId = {}, pic = wordPics_(), goro = wordGoros_();
  jsonFiles_('words_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (w) { byId[w.id] = w; });
  });
  return Object.keys(byId).map(function (k) { const w = byId[k]; if (pic[w.id]) w.img = pic[w.id]; if (goro[w.id]) w.goro = goro[w.id]; return w; });
}
function words_(pool) {
  const cf = folder_(), imgUrl = {};
  // 順番待ちの語（pool）は、それを分かるアプリ（pool:1 で頼む）にだけ渡す。古いアプリが受け取ると Anki の期日のまま全部が一度に出るため（2026-12-14）
  const list = wordsList_().filter(function (w) { return pool || !w.pool; });
  list.forEach(function (w) {   // 「どうしても覚えられない語」の絵（2段目で毎週作る）
    if (w.img && !(w.img in imgUrl)) imgUrl[w.img] = fileUrl_(cf, w.img, 'img');
    w.imgUrl = w.img ? imgUrl[w.img] : '';
  });
  return { ok: true, words: list, at: wordsStamp_() };
}

function episode_(n) {
  var hit = null;
  jsonFiles_('kyoyo_episodes_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (e) { if (e.ep === n) hit = e; });
  });
  return hit ? { ok: true, ep: { ep: hit.ep, text: hit.text } } : { ok: false, error: 'no episode' };
}

// ---- 記録を合わせる（アプリの mergeState_ と同じ決まり） ----
// cards＝最後に答えた方／log＝和（id＋時刻で重ならない）／flags・skip・mine＝印や作った時刻の新しい方／minedel＝消したカード
// skip＝「覚えない」（2026-12-07）。出題とまとめの数から外す。覚え具合の記録は残す
// goro＝「ゴロが欲しい」英単語（2026-12-09）。flags と同じく時刻の新しい方
function mergeState_(a, b) {
  a = a || {}; b = b || {};
  const out = { cards: {}, log: [], flags: {}, mine: {}, minedel: {}, skip: {}, goro: {}, undone: {}, heard: {} };
  // heard＝教養の配信を聞いたか（回ごと・2026-12-26）。時刻の新しい方
  [a.heard || {}, b.heard || {}].forEach(function (m) {
    Object.keys(m).forEach(function (k) { const x = m[k]; if (!out.heard[k] || x.t > out.heard[k].t) out.heard[k] = x; });
  });
  // undone＝Undo で取り消した答え（id|時刻|出し直しか）。記録にもカードの覚え具合にも戻さない（2026-12-26）
  [a.undone || {}, b.undone || {}].forEach(function (m) {
    Object.keys(m).forEach(function (k) { out.undone[k] = Math.max(out.undone[k] || 0, m[k]); });
  });
  [a.cards || {}, b.cards || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) {
      const x = m[id], y = out.cards[id];
      if (out.undone[id + '|' + (x.last_review || '') + '|0']) return;
      if (!y || String(x.last_review || '') > String(y.last_review || '')) out.cards[id] = x;
    });
  });
  const seen = {};
  (a.log || []).concat(b.log || []).forEach(function (l) {
    const k = l.id + '|' + l.t + '|' + (l.retry ? 1 : 0);
    if (!seen[k] && !out.undone[k]) { seen[k] = 1; out.log.push(l); }
  });
  out.log.sort(function (x, y) { return x.t < y.t ? -1 : x.t > y.t ? 1 : 0; });
  [a.flags || {}, b.flags || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { const x = m[id]; if (!out.flags[id] || x.t > out.flags[id].t) out.flags[id] = x; });
  });
  [a.skip || {}, b.skip || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { const x = m[id]; if (!out.skip[id] || x.t > out.skip[id].t) out.skip[id] = x; });
  });
  [a.goro || {}, b.goro || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { const x = m[id]; if (!out.goro[id] || x.t > out.goro[id].t) out.goro[id] = x; });
  });
  [a.minedel || {}, b.minedel || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { out.minedel[id] = Math.max(out.minedel[id] || 0, m[id]); });
  });
  [a.mine || {}, b.mine || {}].forEach(function (m) {
    Object.keys(m).forEach(function (id) { const x = m[id]; if (!out.minedel[id] && (!out.mine[id] || (x.t || 0) > (out.mine[id].t || 0))) out.mine[id] = x; });
  });
  Object.keys(out.minedel).forEach(function (id) { delete out.cards[id]; delete out.flags[id]; delete out.skip[id]; });
  return out;
}

// 前はロックを持ったまま、まとめ（Driveのカードのファイルを何本も読む＝30秒前後）まで作っていた。続けて答えると次の保存が
// 20秒の待ちを超えて「ロックのタイムアウト」になった（2026-12-31）。ロックの中は「記録を読む・合わせる・書く」だけにする
function push_(incoming, later) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, error: 'busy' };
  var merged;
  try {
    merged = mergeState_(readJson_(STATE_FILE), incoming);
    merged.updated = new Date().toISOString();
    writeJson_(STATE_FILE, merged);
  } finally {
    lock.releaseLock();
  }
  if (!later) { try { sum_(merged); } catch (err) { console.error('sum: ' + err); } }   // まとめが作れなくても、記録は残っている
  return { ok: true, state: merged };
}

// まとめを作り直す。作っている間に別の回がもっと新しい記録で書いていたら、古い方で上書きしない
function sum_(state) {
  const s = state || readJson_(STATE_FILE);
  if (!s) return { ok: true };
  const sm = summary_(s), cur = readJson_(SUMMARY_FILE);
  if (!cur || String(cur.updated || '') <= String(sm.updated || '')) writeJson_(SUMMARY_FILE, sm);
  return { ok: true };
}

// 定期実行が読むまとめ（④・2026-11-28）。朝のブリーフィング（news-check）が Drive の検索の抜粋だけで読めるよう小さく保つ（2,000字まで）。
//  by_date＝今日から7日分の「その日に出る枚数」（新しいカード＋期日の来たカード・1日20枚まで＝アプリと同じ）
//  weak＝苦手なカード（最初の答えで2回以上忘れた・多い順に10枚）＝毎週の原稿づくりが「苦手なカードからの1問」に使う。英単語は入れない
//  by_date の ad＝その日に出るAUTODIDACTの枚数（教養の20枚とは別枠・新しい問題は1日5問まで・復習は全部）／ad_flags＝「直してほしい」印のAUTODIDACTのカード（金曜の作り足しが直す）。weak・flags・learned には入れない（2026-12-23）
//  by_date の words＝その日に出る英単語の枚数（別枠・上限なし＝2026-12-11〜。前は1日10枚まで）／words_pic＝「絵が欲しい」印の付いた英単語（毎朝の絵づくりが使う）
//  words_next＝印は無いが絵のまだ無い学習中の語（忘れた回数の多い順・5つ）＝words_pic が空の日も1日1枚作るため（2026-12-13）
//  words_goro＝「ゴロが欲しい」印の付いた英単語でゴロがまだ無いもの（毎朝のゴロづくりが使う・2026-12-09）
//  words_waiting＝順番待ちの英単語（words の pool でまだ入れていない語）の数。アプリが1日7語まで・たまった日は入れない（2026-12-14）
// 1日の区切りは26時＝翌朝2時（アプリと同じ・2026-12-16 本人「暗記アプリの日付変更時間26時にしたい」）
const DAY_SHIFT_ = 2 * 3600000;
function dayOf_(t) { return Utilities.formatDate(new Date(new Date(t).getTime() - DAY_SHIFT_), TZ, 'yyyy-MM-dd'); }
function groupOf_(id) { const m = /^kyoyo-(\d+)-/.exec(id); return m ? 'ep' + m[1] : id; }
function summary_(s) {
  const MAX_PER_DAY = 20, MAX_WORDS_PER_DAY = Infinity, DAY = 86400000, SPREAD_FROM = 2;
  const now = new Date(), cards = s.cards || {}, del = {};
  Object.keys(s.minedel || {}).forEach(function (id) { del[id] = 1; });
  Object.keys(s.skip || {}).forEach(function (id) { if (s.skip[id].on) del[id] = 1; });   // 覚えないカードも、出る枚数・苦手・印から外す
  const lapses = {}, lastNg = {}, days = {};
  (s.log || []).forEach(function (l) {
    if (l.retry) return;
    days[dayOf_(l.t)] = 1;
    if (!l.ok) { lapses[l.id] = (lapses[l.id] || 0) + 1; lastNg[l.id] = l.t; }
  });
  // カードの一覧は kyoyo_cards_*.json だけを読む（dataAll_ は絵・音声のURLづくりまでして重いので使わない）
  const byId = {};
  jsonFiles_('kyoyo_cards_').forEach(function (f) {
    JSON.parse(f.getBlob().getDataAsString('UTF-8')).forEach(function (c) { byId[c.id] = { id: c.id, date: c.date }; });
  });
  var all = Object.keys(byId).map(function (k) { return byId[k]; });
  Object.keys(s.mine || {}).forEach(function (id) { all.push(s.mine[id]); });
  all = all.filter(function (c) { return c && !del[c.id]; });
  const wordIds = {}, hasPic = {}, hasGoro = {}, words = wordsList_();
  words.forEach(function (w) { wordIds[w.id] = 1; if (w.img) hasPic[w.id] = 1; if (w.goro) hasGoro[w.id] = 1; });
  const isAd = function (id) { return /^ad-/.test(id); }, AD_NEW_PER_DAY = 5;
  const adList = (adCards_() || []).filter(function (c) { return !del[c.id]; });
  var adStarted = 0;   // この先の日に、前の日までで始めているはずの新しい問題の数
  const byDate = {}, POOL_PER_DAY = 7, POOL_HOLD = 70;   // アプリと同じ（2026-12-14 40→50・12-15 50→70）
  var waiting = words.filter(function (w) { return w.pool && !cards[w.id] && !del[w.id]; }).length;
  const waiting0 = waiting;
  for (var i = 0; i < 7; i++) {
    const d = dayOf_(now.getTime() + i * DAY);
    const end = new Date(new Date(d + 'T23:59:59+09:00').getTime() + DAY_SHIFT_);   // 翌朝1:59:59まで
    const freshList = all.filter(function (c) { return !cards[c.id] && c.date < d; });
    const fresh = freshList.length;
    // 同じ回のカードは、3回目以降は同じ日に1枚だけ（アプリの spread と同じ決まり・2026-11-30）
    const busy = {};
    if (i === 0) (s.log || []).forEach(function (l) { if (!l.retry && dayOf_(l.t) === d) busy[groupOf_(l.id)] = 1; });
    freshList.forEach(function (c) { busy[groupOf_(c.id)] = 1; });
    const dueIds = Object.keys(cards).filter(function (id) { return !del[id] && !wordIds[id] && !isAd(id) && new Date(cards[id].due) <= end; });
    dueIds.forEach(function (id) { if ((cards[id].reps || 0) < SPREAD_FROM) busy[groupOf_(id)] = 1; });
    const due = dueIds.filter(function (id) {
      if (!/^kyoyo-\d+-/.test(id) || (cards[id].reps || 0) < SPREAD_FROM) return true;
      const g = groupOf_(id);
      if (busy[g]) return false;
      busy[g] = 1; return true;
    }).length;
    const total = Math.min(MAX_PER_DAY, fresh + due);
    // 順番待ちの英単語（pool・まだ入れていない）は数えない。入れる分はアプリと同じ決まりの見込み＝覚えている語が POOL_HOLD 語より少ない日に POOL_PER_DAY 語まで（2026-12-14）
    var wn = words.filter(function (w) { return !del[w.id] && (cards[w.id] ? new Date(cards[w.id].due) <= end : !w.pool && w.date < d); }).length;
    const added = i === 0 ? words.filter(function (w) { return cards[w.id] && cards[w.id].intro === d; }).length : 0;
    const room = Math.min(POOL_PER_DAY, POOL_HOLD - (wn - added)) - added;   // 覚えている語と入れた語を合わせてPOOL_HOLD語まで・7語まで（アプリと同じ）
    if (waiting > 0 && room > 0) { const n = Math.min(room, waiting); wn += n; waiting -= n; }
    const adNew = adList.filter(function (c) { return !cards[c.id] && c.date < d; }).length - adStarted;
    const adDone = i === 0 ? Object.keys(cards).filter(function (id) { return isAd(id) && cards[id].reps === 1 && cards[id].last_review && dayOf_(cards[id].last_review) === d; }).length : 0;
    const adFresh = Math.max(0, Math.min(adNew, AD_NEW_PER_DAY - adDone));
    adStarted += adFresh;
    const adDue = adList.filter(function (c) { return cards[c.id] && new Date(cards[c.id].due) <= end; }).length;
    byDate[d] = { total: total, new: Math.min(fresh, total), review: Math.max(0, total - Math.min(fresh, total)), words: Math.min(MAX_WORDS_PER_DAY, wn), ad: adFresh + adDue };
  }
  const weak = Object.keys(lapses).filter(function (id) { return lapses[id] >= 2 && cards[id] && !wordIds[id] && !isAd(id) && !del[id]; })
    .sort(function (x, y) { return lapses[y] - lapses[x] || (lastNg[y] > lastNg[x] ? 1 : -1); }).slice(0, 10)
    .map(function (id) { return { id: id, lapses: lapses[id] }; });
  const flags = Object.keys(s.flags || {}).filter(function (id) { return s.flags[id].on && !wordIds[id] && !isAd(id) && !del[id]; }).slice(0, 20);
  const adFlags = Object.keys(s.flags || {}).filter(function (id) { return s.flags[id].on && isAd(id) && !del[id]; }).slice(0, 10);
  const wordsPic = Object.keys(s.flags || {}).filter(function (id) { return s.flags[id].on && wordIds[id] && !hasPic[id] && !del[id]; }).slice(0, 10);   // 絵がまだ無い語だけ
  // 印が無い日も1日1枚の絵を作れるよう、学んでいる語で絵の無いものを忘れた回数の多い順・期日の近い順に5つ（2026-12-13 本人「一日一枚必ず作ろう」）
  const wordsNext = Object.keys(cards).filter(function (id) { return wordIds[id] && !hasPic[id] && !del[id] && wordsPic.indexOf(id) < 0; })
    .sort(function (x, y) { return (lapses[y] || 0) - (lapses[x] || 0) || (new Date(cards[x].due) - new Date(cards[y].due)); }).slice(0, 5);
  const wordsGoro = Object.keys(s.goro || {}).filter(function (id) { return s.goro[id].on && wordIds[id] && !hasGoro[id] && !del[id]; }).slice(0, 10);   // ゴロがまだ無い語だけ
  return { by_date: byDate, updated: s.updated, learned: Object.keys(cards).filter(function (id) { return !wordIds[id] && !isAd(id); }).length,
           words: Object.keys(cards).filter(function (id) { return wordIds[id]; }).length, weak: weak, flags: flags, ad_flags: adFlags, words_pic: wordsPic, words_next: wordsNext, words_waiting: waiting0, words_goro: wordsGoro,
           days: Object.keys(days).sort().slice(-14) };
}
