# BLUEPRINT — Music Analyzer

## 1. プロジェクト概要

YouTube の URL またはローカル音声ファイルから楽曲の音声を取得し、楽器パートごと（ボーカル・ドラム・ベース・ギター・ピアノ・ブラス・ストリングス等）に音源分離および楽曲構造解析（イントロ・Aメロ・サビ等）を行い、ブラウザ上でマルチトラック再生・耳コピ練習・ダウンロードができる個人用 Web アプリケーション。

### コア要件
- **個人専用アクセス制御**: Google OAuth（テストモード＋単一アカウント許可）により、オーナー以外のログインおよびデータアクセスを遮断する。
- **Google AI Pro の有効活用**:
  - 音源分離・楽曲構造解析の GPU 処理は Google Colab（Google AI Pro 付随の CU）で実行する。
  - 分離後の音声ファイルおよびジョブ管理データは Google Drive（2TB）に永久保存する。
- **常時稼働 Web UI**: Cloudflare Pages 上の静的 SPA として常時公開し、Colab 停止中でも過去楽曲の再生・練習・ダウンロード・新規ジョブ登録を行えるようにする。

---

## 2. システムアーキテクチャ

### 全体構成図

```mermaid
flowchart LR
    User["ユーザー（PC / タブレット / スマホ）"]
    Web["Web アプリ\n(Cloudflare Pages / React + Vite)"]
    Auth["Google OAuth 2.0\n(GIS / テストモード単一許可)"]
    Drive["Google Drive (2TB)\n・jobs/ (ジョブキュー)\n・tracks/ (FLAC + metadata)\n・uploads/ (ローカル入力)\n・config/cookies.txt"]
    Colab["Google Colab GPU ワーカー\n・yt-dlp (音声抽出)\n・Demucs / RoFormer (音源分離)\n・allin1 (楽曲構造解析)"]

    User --> Web
    Web <--> Auth
    Web <-->|"Google Drive API v3\n(REST / Bearer Token)"| Drive
    Colab <-->|"drive.mount()\nポーリング & 直接読み書き"| Drive
```

### コンポーネント責務

| コンポーネント | 役割 | ホスティング / 実行環境 |
|---|---|---|
| **Web フロントエンド** | ログイン、ジョブ登録、ローカル音声アップロード、ライブラリ管理、マルチトラック再生・練習、セクション編集、ダウンロード | Cloudflare Pages（静的ホスティング） |
| **データストア & キュー** | ジョブ状態 JSON、分離済みステム FLAC、解析メタデータ、YouTube 用 `cookies.txt` の保管 | Google Drive（`MyDrive/MusicAnalyzer/`） |
| **GPU ワーカー** | `jobs/` を監視し、音声取得 → 音源分離 → 楽曲構造解析 → FLAC 保存 → ステータス更新を自動実行。アイドル時は自動切断して CU を節約 | Google Colab（GPU ランタイム） |

---

## 3. 認証・セキュリティ設計

- **認証方式**: Google Identity Services (GIS) を用いた Google OAuth 2.0（クライアントサイド SPA）。
- **アクセス制限**:
  - Google Cloud Console の OAuth 同意画面を「テスト（Testing）」モードで運用し、テストユーザーにオーナーの Google アカウントのみを登録する。
  - フロントエンド側でも環境変数 `VITE_ALLOWED_EMAIL` と取得したユーザーメールを照合し、不一致の場合は即座にトークンを破棄してアクセスを拒否する。
- **OAuth スコープ**:
  - `https://www.googleapis.com/auth/drive`（または専用フォルダ管理に必要な最小限の Drive スコープ。Colab が作成したファイルを Web UI から読み取る必要があるため、アプリ作成ファイル限定の `drive.file` ではなく `drive` スコープを使用し、コード上で操作対象を `MusicAnalyzer` フォルダ配下に限定する）
  - `openid email profile`（ユーザー識別・表示用）
- **トークン更新**: GIS のサイレント再認証または有効期限検知による再ログインプロンプトを提供し、1時間経過後もスムーズに継続利用できるようにする。
- **Colab 側認証**: `google.colab.drive.mount('/content/drive')` を使用するため、外部 API キーやトンネル公開は不要。

---

## 4. Google Drive ディレクトリ構成 & データスキーマ

ルートフォルダ: `MyDrive/MusicAnalyzer/`

```text
MyDrive/MusicAnalyzer/
├── config/
│   └── cookies.txt              # YouTube ボット対策用（ユーザーが手動配置）
├── uploads/
│   └── <jobId>.<ext>            # Web UI から直接アップロードされたローカル音声
├── jobs/
│   └── <jobId>.json             # ジョブキュー（pending / processing / completed / failed）
└── tracks/
    └── <trackId>/
        ├── metadata.json        # 曲情報・ステム一覧・BPM・セクション（手動編集反映先）
        ├── original.flac        # 元の楽曲音声（任意・参照用）
        ├── vocals.flac
        ├── drums.flac
        ├── bass.flac
        ├── guitar.flac
        ├── piano.flac
        ├── brass.flac           # 詳細プリセット時
        ├── strings.flac         # 詳細プリセット時
        └── other.flac
```

### `jobs/<jobId>.json` スキーマ

```json
{
  "id": "job_20261206_010000_abcd",
  "sourceType": "youtube",
  "youtubeUrl": "https://www.youtube.com/watch?v=...",
  "uploadFileId": null,
  "title": "曲タイトル（任意・未指定時はyt-dlpから取得）",
  "preset": "standard",
  "status": "pending",
  "progress": 0,
  "progressMessage": "待機中",
  "trackId": null,
  "error": null,
  "createdAt": "2026-12-06T01:00:00Z",
  "updatedAt": "2026-12-06T01:00:00Z"
}
```

- `sourceType`: `"youtube"` | `"upload"`
- `preset`: `"standard"`（Demucs 6-stem）| `"detailed"`（多段分離・ブラス等対応）
- `status`: `"pending"` | `"processing"` | `"completed"` | `"failed"`

### `tracks/<trackId>/metadata.json` スキーマ

```json
{
  "id": "trk_20261206_010000_abcd",
  "jobId": "job_20261206_010000_abcd",
  "title": "Song Title",
  "artist": "Artist Name",
  "sourceType": "youtube",
  "sourceUrl": "https://www.youtube.com/watch?v=...",
  "thumbnailUrl": "https://...",
  "duration": 243.5,
  "sampleRate": 44100,
  "preset": "detailed",
  "bpm": 128.0,
  "stems": [
    { "name": "vocals", "label": "Vocals", "fileName": "vocals.flac", "color": "#f43f5e" },
    { "name": "drums", "label": "Drums", "fileName": "drums.flac", "color": "#f59e0b" },
    { "name": "bass", "label": "Bass", "fileName": "bass.flac", "color": "#10b981" },
    { "name": "guitar", "label": "Guitar", "fileName": "guitar.flac", "color": "#3b82f6" },
    { "name": "piano", "label": "Piano", "fileName": "piano.flac", "color": "#8b5cf6" },
    { "name": "brass", "label": "Brass", "fileName": "brass.flac", "color": "#eab308" },
    { "name": "strings", "label": "Strings", "fileName": "strings.flac", "color": "#ec4899" },
    { "name": "other", "label": "Other", "fileName": "other.flac", "color": "#64748b" }
  ],
  "sections": [
    { "id": "sec_1", "label": "intro", "start": 0.0, "end": 16.2 },
    { "id": "sec_2", "label": "verse", "start": 16.2, "end": 48.5 },
    { "id": "sec_3", "label": "chorus", "start": 48.5, "end": 80.0 }
  ],
  "createdAt": "2026-12-06T01:05:00Z",
  "updatedAt": "2026-12-06T01:05:00Z"
}
```

---

## 5. Colab GPU ワーカー設計

配置場所: `colab/`（`music_analyzer_worker.ipynb` およびモジュール化された Python スクリプト群）

### 処理パイプライン
1. **初期化**: Google Drive マウント、作業フォルダ確認、依存パッケージ確認（`yt-dlp`, `demucs`, `audio-separator`, `allin1`, `soundfile`, `ffmpeg`）。
2. **ポーリングループ**: `jobs/` 内の `status == "pending"` の JSON を作成日時順に取得。
3. **音声取得**:
   - `youtube`: `yt-dlp` で最高音質音声を WAV/FLAC として取得。`config/cookies.txt` が存在する場合は `--cookies` オプションを自動付与。曲タイトル・アーティスト・サムネイル URL も抽出。
   - `upload`: `uploads/<jobId>.*` をローカル作業領域へコピーし、ffmpeg で 44.1kHz ステレオ WAV に正規化。
4. **音源分離**:
   - **標準プリセット (`standard`)**: `htdemucs_6s` を実行し、`vocals`, `drums`, `bass`, `guitar`, `piano`, `other` の 6 ステムを生成。
   - **詳細プリセット (`detailed`)**:
     - Stage 1: `htdemucs_6s`（または BS-RoFormer 併用）で基本 6 ステムを分離。
     - Stage 2: 残余トラック（`other` 等）に対して `audio-separator`（RoFormer / MDX23C / Bandit 系のブラス・ストリングス特化モデル）を適用し、`brass`・`strings`・残りの `other` を抽出。
     - ※モデルファイルは Drive のキャッシュフォルダ（`MyDrive/MusicAnalyzer/.model_cache/`）に保存し、2回目以降の起動時の再ダウンロード時間を短縮する。
5. **楽曲構造解析**:
   - `allin1` を元音源に対して実行し、`bpm` と `sections`（`intro`, `verse`, `chorus`, `bridge`, `solo`, `outro` 等の開始・終了秒）を抽出。
6. **出力 & ステータス更新**:
   - 各ステムを `FLAC`（44.1kHz, 16bit or 24bit, 圧縮レベル 5）にエンコードして `tracks/<trackId>/` へ書き出し。
   - `metadata.json` を生成・保存。
   - `jobs/<jobId>.json` を `completed`（または例外時は `failed` + エラー内容）に更新。アップロード元一時ファイルは必要に応じてクリーンアップ。
7. **CU 節約（自動切断）**:
   - 設定値 `AUTO_DISCONNECT_MINUTES`（デフォルト `5` 分、`0` で常駐モード）。
   - `pending` ジョブが 0 件の状態が指定時間継続したら、`google.colab.runtime.unassign()` を呼び出してランタイムを自動解放する。

---

## 6. フロントエンド設計

### 技術スタック
- **フレームワーク**: React 19 + TypeScript + Vite
- **スタイリング**: Tailwind CSS（ダークテーマ・DAW 風スタジオ UI）
- **アイコン**: Lucide React
- **音声エンジン**: Web Audio API + SoundTouch（AudioWorklet または ScriptProcessor / タイムストレッチ・ピッチシフト処理）
- **波形描画**: Canvas ベースの軽量マルチトラック波形レンダラー（AudioBuffer のピークデータから高速描画）
- **エクスポート**:
  - ブラウザ内 WAV エンコーダー（OfflineAudioContext + RIFF/WAV 生成）
  - カスタムミックス書き出し（OfflineAudioContext で現在の Mute / Solo / Volume 設定を合成）
  - ZIP 生成（`fflate` または `jszip` で全ステムを一括 ZIP 化）

### 画面構成
1. **ログイン画面**: アプリロゴ + 「Google でログイン」ボタンのみ。
2. **メインレイアウト（レスポンシブ）**:
   - **ヘッダー**: アプリ名、ジョブキュー状態バッジ（処理中/待機中件数）、新規曲追加ボタン、Colab ノートブックを開くショートカット、ログアウト。
   - **サイドバー / ライブラリ一覧**（モバイルではドロワーまたはタブ切替）:
     - 分離済み楽曲一覧（検索・ソート・削除）
     - 実行中 / 待機中 / 失敗ジョブの進捗リスト（手動・自動リフレッシュ、失敗ジョブの再試行/削除）
   - **新規ジョブ登録モーダル**:
     - タブ1: YouTube URL 入力
     - タブ2: ローカル音声ファイルドラッグ＆ドロップ（Drive の `uploads/` へアップロードしてジョブ作成）
     - 分離プリセット選択（標準 6 ステム / 詳細・ブラス対応）
   - **スタジオプレイヤー画面（メイン領域）**:
     - **楽曲ヘッダー**: 曲名・アーティスト・BPM・プリセットバッジ・ダウンロードメニュー（カスタムミックス WAV、全ステム ZIP）
     - **セクションバー & マスター波形**:
       - `allin1` で解析されたセクション（Intro / Verse / Chorus 等）を色分けブロックで表示
       - クリックで即座にシーク、ダブルクリックまたはボタンでワンクリック A-B ループ設定
       - 「セクション編集モード」でラベル名・開始/終了位置の追加・削除・微調整が可能（変更は Drive の `metadata.json` へ即時保存）
     - **トランスポート & 練習コントロール**:
       - 再生 / 一時停止 / 頭出し / 現在時刻・総時間
       - A-B 区間リピート（A 点・B 点設定 / 解除）
       - 再生速度スライダー（0.5x 〜 1.5x、音程維持）
       - キー（ピッチ）シフト（-6 〜 +6 半音、速度維持）
     - **マルチトラックミキサー**:
       - 各ステム行: パート名・色インジケータ、Mute (`M`)、Solo (`S`)、音量フェーダー、個別波形、個別ダウンロード（FLAC / WAV）

---

## 7. リポジトリ構成案

```text
music_analyzer/
├── BLUEPRINT.md              # 本設計書
├── PROGRESS.md               # 進捗・TODO 管理
├── README.md                 # セットアップ・運用手順書
├── .gitignore
├── web/                      # フロントエンド (Vite + React + TS + Tailwind)
│   ├── package.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── .env.example          # VITE_GOOGLE_CLIENT_ID, VITE_ALLOWED_EMAIL 等
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── types/            # Job, Track, Stem, Section 等の型定義
│       ├── services/
│       │   ├── auth.ts       # Google Identity Services 認証
│       │   ├── drive.ts      # Google Drive API v3 ラッパー
│       │   └── audioEngine.ts # Web Audio 同期再生・速度/ピッチ・書き出し
│       ├── components/       # UI コンポーネント群
│       └── utils/            # WAV エンコーダ、ZIP 生成、波形ピーク計算
└── colab/                    # Google Colab ワーカー
    ├── music_analyzer_worker.ipynb
    └── worker/
        ├── __init__.py
        ├── config.py
        ├── downloader.py     # yt-dlp + cookies.txt / ローカル入力処理
        ├── separator.py      # Demucs / audio-separator 多段分離
        ├── analyzer.py       # allin1 楽曲構造解析
        └── main.py           # ポーリングループ & 自動切断
```

---

## 8. デプロイ・運用フロー

1. **Google Cloud 設定**: プロジェクト作成 → Google Drive API 有効化 → OAuth 同意画面（テストモード・自分のメールのみ登録）→ Web アプリ用 OAuth クライアント ID 発行（承認済み JavaScript 生成元に `http://localhost:5173` と Cloudflare Pages の URL を登録）。
2. **Cloudflare デプロイ（Workers Static Assets / Wrangler）**: `web/wrangler.jsonc` を用いて GitHub リポジトリ連携（ルート `web`、ビルドコマンド `npm run build`、デプロイコマンド `npx wrangler deploy`）またはローカルから `npm run deploy` でデプロイ。ビルド環境変数に `VITE_GOOGLE_CLIENT_ID`, `VITE_ALLOWED_EMAIL`, `VITE_DEMO_MODE=false` を設定。
3. **日常利用**:
   - Web アプリから YouTube URL またはローカル音声でジョブを登録。
   - 処理したいタイミングで Colab ノートブックを開いて「すべて実行」。
   - 処理完了後は 5 分で自動切断されるため放置して OK。Web アプリ上でいつでも再生・耳コピ・ダウンロードが可能。
