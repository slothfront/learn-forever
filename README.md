# LEARN FOREVER

> Learn as if you were to live forever.

ポッドキャスト「世界の教養」のカードを、毎日少しずつ思い出して覚えるための1人用のアプリ。

- 問いを見て思い出してから答えを見る・ボタンは FORGOT／GOT IT の2つ
- カードは放送日の翌日から出る。間隔は FSRS-6（[ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 5.4.2・MIT）の既定の値・目標の正答率0.9
- カードと記録は作者の Google（Apps Script・`gas/`）にある。合言葉が無いと読めない
- ホーム画面に追加すると、アプリとして開く。電波が無くても開ける（`sw.js`：本体・字体・今日と明日のカードの絵・読んだ回の本文30回分を端末に置く。記録は端末にたまり、つながったら送る）。音声は電波が要る
- `gas/` を main に入れると、Actions が「SLOTHFRONT 更新係」（slothfront/practice-note の `gas-updater/`）に合図し、GAS が入れ替わる（URLは変わらない）

IT COMPOUNDS.
