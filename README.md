# Music Analyzer

YouTube の URL またはローカル音声ファイルから楽曲を取得し、楽器パートごとの音源分離（6 ステム標準 / ブラス・ストリングス対応の詳細プリセット）と楽曲構造解析（BPM・Intro / Verse / Chorus 等）を行い、ブラウザ上でマルチトラック再生・耳コピ練習・ダウンロードができる個人用 Web スタジオアプリケーションです。

- **Web フロントエンド**: Cloudflare Pages（React 19 + TypeScript + Vite + Tailwind CSS + Web Audio API）
- **ストレージ＆ジョブキュー**: Google Drive（`MyDrive/MusicAnalyzer/`）
- **GPU ワーカー**: Google Colab（`yt-dlp` + `Demucs` / `audio-separator` + `allin1` + アイドル時自動切断）
- **認証**: Google Identity Services (GIS) + OAuth テストモード単一アカウント制限 (`VITE_ALLOWED_EMAIL`)

---

## 主な機能

- **個人専用ログイン & Google Drive 連携**: 許可されたオーナーアカウントのみアクセス可能。`MyDrive/MusicAnalyzer/` を自動構築します。
- **ジョブ登録＆進捗モニター**: YouTube URL またはローカル音声ファイル（ドラッグ＆ドロップ）から分離ジョブを登録。プリセット選択（標準 6-stem / 詳細 Brass・Strings 対応）、失敗ジョブ再試行に対応。
- **マルチトラック同期プレイヤー＆ミキサー**: 全ステムの同期再生、パート別 Mute (`M`) / Solo (`S`) / 音量フェーダー、Canvas 波形クリックシーク、`Space` キー再生/一時停止。
- **耳コピ・練習コントロール**: A-B 区間リピート、再生速度変更（0.5x–1.5x・音程維持）、キー/ピッチ変更（-6〜+6 半音・速度維持）。
- **楽曲構造ジャンプ＆手動編集**: 解析されたセクション（Intro / Verse / Chorus 等）をクリックで即ジャンプ、ダブルクリックまたはボタンでワンクリック A-B ループ。手動編集して Google Drive の `metadata.json` へ即時保存。
- **書き出し・ダウンロード**: 個別ステム（WAV / 元 FLAC）、現在のミキサー設定を反映したカスタムミックス WAV（マイナスワン等）、全ステム一括 ZIP。
- **開発用デモモード**: Google OAuth / Drive API なしで合成マルチトラック音声を使って全機能をローカル検証可能。

---

## ディレクトリ構成

```text
music_analyzer/
├── BLUEPRINT.md                     # システム設計書
├── PROGRESS.md                      # 進捗・TODO 管理
├── README.md                        # 本ドキュメント
├── web/                             # フロントエンド (React + Vite + TS + Tailwind)
│   ├── src/
│   │   ├── components/              # UI コンポーネント
│   │   ├── services/                # GIS 認証, Drive API v3, デモモック, Web Audio エンジン
│   │   ├── types/                   # Job / Track / Stem / Section 型定義
│   │   └── utils/                   # WAV エンコーダ, ZIP 書き出し, 波形ピーク, デモ音源生成
│   └── e2e/                         # Playwright E2E テスト
└── colab/                           # Google Colab GPU ワーカー
    ├── music_analyzer_worker.ipynb  # Colab 実行用ノートブック
    ├── worker/                      # ダウンロード・音源分離・構造解析・ポーリング処理
    └── tests/                       # Python ユニットテスト
```

---

## ローカル開発 & デモモード起動

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

ブラウザで `http://localhost:5173/?demo=1`（または `VITE_DEMO_MODE=true` を設定して `http://localhost:5173/`）を開くと、Google アカウント未設定でも**デモモード**（モック Drive + 合成 8 ステム / 6 ステム音声）で全機能を体験・開発できます。

---

## セットアップ手順（本番運用）

### 1. Google Cloud Console（OAuth 2.0 & Drive API）

1. [Google Cloud Console](https://console.cloud.google.com/) で新規プロジェクトを作成します。
2. **API とサービス → ライブラリ** から **Google Drive API** を有効化します。
3. **OAuth 同意画面** を設定します:
   - User Type: **外部（External）**
   - 公開ステータス: **テスト（Testing）** のまま維持
   - テストユーザー: **オーナー自身の Google アカウントのみ** を登録
   - スコープ: `https://www.googleapis.com/auth/drive`, `openid`, `email`, `profile`
4. **認証情報 → OAuth クライアント ID を作成**:
   - アプリケーションの種類: **ウェブ アプリケーション**
   - 承認済みの JavaScript 生成元:
     - `http://localhost:5173`（ローカル開発用）
     - `https://<your-project>.pages.dev`（Cloudflare Pages 本番 URL）
5. 発行されたクライアント ID を控えておきます。

### 2. Cloudflare へのデプロイ（Workers Static Assets / Wrangler）

`web/wrangler.jsonc` に静的アセット SPA 配信設定を同梱しています。

#### 方法 A: Cloudflare Dashboard から Git 連携（おすすめ）
1. Cloudflare Dashboard → **Workers & Pages → アプリケーションを作成する → Git リポジトリからインポート** で本リポジトリを選択します。
2. ビルド・デプロイ設定を入力します:
   - **Root directory**: `web`
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
3. **ビルド用の環境変数（Build variables）** を設定します:
   - `VITE_GOOGLE_CLIENT_ID`: 手順 1 で取得した OAuth クライアント ID
   - `VITE_ALLOWED_EMAIL`: 許可するオーナーの Google メールアドレス
   - `VITE_COLAB_NOTEBOOK_URL`: 自分の Google Colab ノートブック URL（任意）
   - `VITE_DEMO_MODE`: `false`
4. デプロイ後に発行された URL（`https://music-analyzer.<subdomain>.workers.dev` またはカスタムドメイン）を、手順 1 の Google Cloud OAuth クライアント「承認済みの JavaScript 生成元」に追加して保存します。

#### 方法 B: ローカルから Wrangler CLI で直接デプロイ
```bash
cd web
npx wrangler login
npm run deploy
```
※ローカルからデプロイする場合は、`web/.env.production`（または `.env.local`）に `VITE_GOOGLE_CLIENT_ID` / `VITE_ALLOWED_EMAIL` / `VITE_DEMO_MODE=false` を設定してから実行してください。

### 3. Google Colab GPU ワーカーの運用

1. `colab/music_analyzer_worker.ipynb` を Google Colab にアップロード（または GitHub から直接開く）します。
2. ランタイムのタイプを **GPU（T4 / L4 / A100 等）** に設定します。
3. セル 1 の `REPO_URL` に本リポジトリの URL を指定し（プライベートリポジトリの場合は Drive の `MyDrive/MusicAnalyzer/colab/` に `colab/` フォルダを配置して空欄のままにする）、**「すべて実行」** をクリックします。
4. `MyDrive/MusicAnalyzer/jobs/` にある `pending` ジョブが自動で処理され、完了後に `AUTO_DISCONNECT_MINUTES`（デフォルト 5 分）アイドル状態が続くと自動でランタイムを解放します。

#### YouTube ボット対策用 `cookies.txt` の配置

YouTube ダウンロード時にボット認証エラーが発生する場合は、ログイン済みブラウザからエクスポートした Netscape 形式の `cookies.txt` を Google Drive の以下パスに配置してください。ワーカーが自動で検出して `--cookies` オプションを付与します。

```text
MyDrive/MusicAnalyzer/config/cookies.txt
```

---

## テスト & ビルド検証コマンド

### フロントエンド（ビルド・ユニットテスト・Playwright E2E）

```bash
cd web
npm run build        # TypeScript 型チェック & Vite 本番ビルド
npm run test:unit    # Vitest ユニットテスト (WAV エンコーダ / 波形 / デモ音声)
npm run test:e2e     # Playwright E2E テスト (デモモードでのフルシナリオ)
```

### Colab Python ワーカー（ユニットテスト）

```bash
python3 -m unittest discover -s colab/tests -v
```
