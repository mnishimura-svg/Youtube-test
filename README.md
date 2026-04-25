# Youtube-test

キーワードで YouTube 動画を検索し、動画一覧の表示・字幕ベースのタイムコード要約・動画ごとのコメント保存ができるシンプルなWebアプリです。

## 機能
- キーワード検索（YouTube Data API v3）
- 検索結果一覧の表示
- 動画選択後、公開字幕（ja/en）からタイムコード付き要約を生成
- 動画ごとのコメントを localStorage に保存/削除

## 使い方
1. `index.html` をブラウザで開く
2. YouTube Data API Key を入力
3. キーワードを入力して検索
4. 動画を選択して「字幕からタイムコード要約を作成」
5. コメント欄でメモを保存

## 注意点
- 要約は字幕が取得できる動画のみ対応します。
- 字幕は `https://www.youtube.com/api/timedtext` の公開データを使用します。
- API Key とコメントはブラウザの localStorage に保存されます。
