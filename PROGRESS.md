# PROGRESS — Music Analyzer

## 現在のステータス
- **現在フェーズ**: Phase 6 完了（全フェーズ実装・ビルド・ユニットテスト・Playwright E2E・README 整備完了）

---

## TODO リスト

### Phase 0: 設計・ドキュメント整備
- [x] 要件ヒアリング・アーキテクチャ設計確定
- [x] `BLUEPRINT.md` 作成
- [x] `PROGRESS.md` 作成

### Phase 1: プロジェクト基盤構築
- [x] Git リポジトリ初期化・`.gitignore` 作成
- [x] `web/` フロントエンドプロジェクト初期化（Vite + React + TypeScript + Tailwind CSS）
- [x] `colab/` ワーカーディレクトリ・基本ファイル構成の作成
- [x] 環境変数テンプレート（`web/.env.example`）および基本型定義（`web/src/types/`）の作成

### Phase 2: Google OAuth & Google Drive API 連携
- [x] Google Identity Services (GIS) 認証モジュール実装（`VITE_ALLOWED_EMAIL` 照合・トークン管理）
- [x] Google Drive API v3 サービス実装（`MusicAnalyzer/` フォルダ自動初期化、JSON 読み書き、ファイル検索・削除、バイナリ取得・アップロード）
- [x] ジョブ登録 UI（YouTube URL 入力 / ローカル音声ファイルアップロード / プリセット選択）
- [x] ライブラリ一覧 & ジョブ進捗モニター UI（一覧表示、ポーリング更新、曲削除、失敗ジョブ再試行）

### Phase 3: Google Colab GPU ワーカー実装
- [x] Drive マウント・フォルダ監視ポーリングループ実装（`colab/worker/main.py`）
- [x] 音声取得モジュール実装（`yt-dlp` + `cookies.txt` 対応 + アップロードファイル正規化）
- [x] 音源分離モジュール実装（標準: `htdemucs_6s` / 詳細: `audio-separator` 多段分離でブラス・ストリングス抽出、モデルキャッシュ対応）
- [x] 楽曲構造解析モジュール実装（`allin1` による BPM・セクション抽出）
- [x] FLAC エンコード・`metadata.json` 書き出し・アイドル時自動切断（`runtime.unassign()`）実装
- [x] 実行用ノートブック（`colab/music_analyzer_worker.ipynb`）作成

### Phase 4: Web Audio プレイヤー＆マルチトラックミキサー実装
- [x] Web Audio 同期マルチトラック再生エンジン実装（FLAC デコード、Mute / Solo / 音量制御、シーク同期）
- [x] 波形ピーク計算＆Canvas 波形コンポーネント実装（クリックシーク、再生ヘッド描画）
- [x] 耳コピ・練習機能実装（A-B 区間リピート、再生速度変更 0.5x–1.5x、キー/ピッチ変更 ±6 半音）

### Phase 5: 楽曲構造ジャンプ・編集 & ダウンロード機能実装
- [x] セクションバー UI 実装（Intro / Verse / Chorus 等の色分け表示、クリックジャンプ、ワンクリック A-B ループ）
- [x] セクション手動編集モード実装（追加・削除・ラベル変更・開始/終了微調整 → Drive の `metadata.json` へ保存）
- [x] ダウンロード機能実装（個別 FLAC / ブラウザ内 WAV 変換 / マイナスワン等カスタムミックス書き出し / 全ステム一括 ZIP）

### Phase 6: UI 仕上げ・検証・デプロイ準備
- [x] ダークテーマ DAW 風 UI のブラッシュアップ & タブレット/スマホ向けレスポンシブ調整
- [x] エラーハンドリング（トークン期限切れ再認証、Drive 通信エラー、大容量ロード進捗表示）
- [x] ビルド検証・動作確認
- [x] `README.md` 作成（Google Cloud OAuth 設定手順、Cloudflare Pages デプロイ手順、Colab 運用・`cookies.txt` 配置手順）

---

## 作業ログ

### 2026-12-06
- プロジェクト要件のヒアリングを完了し、全体アーキテクチャ（Cloudflare Pages + Google OAuth + Google Drive + Google Colab）を確定。
- 設計書 `BLUEPRINT.md` および進捗管理ファイル `PROGRESS.md` を新規作成。
- **Phase 1 完了**: `.gitignore`、`web/` (Vite + React 19 + TS + Tailwind CSS v4)、`colab/worker/` 基本構成、`web/.env.example`、`web/src/types/index.ts` を整備し初回ビルドを確認。
- **Phase 2 完了**: GIS 認証 (`auth.ts`)、Google Drive API v3 (`drive.ts`)、開発用デモモード (`demoDrive.ts` + 合成マルチトラック WAV 生成)、ログイン画面・ヘッダー・サイドバー・新規ジョブモーダルを実装しビルド確認。
- **Phase 3 完了**: Colab GPU ワーカー (`config.py`, `downloader.py`, `separator.py`, `analyzer.py`, `main.py`) と `music_analyzer_worker.ipynb` を実装し、`colab/tests/test_worker.py` の全 5 テストをパス。
- **Phase 4 完了**: Web Audio 同期再生エンジン (`audioEngine.ts` + AudioWorklet ピッチ補正)、波形レンダラー (`waveform.ts`, `WaveformCanvas.tsx`)、トランスポート＆練習コントロール (`TransportControls.tsx`)、マルチトラックミキサー (`StemMixerRow.tsx`, `StudioPlayer.tsx`) を実装しビルド確認。
- **Phase 5 完了**: セクションバー＆編集 UI (`SectionBar.tsx`)、WAV/FLAC/カスタムミックス/ZIP 書き出し (`exporter.ts`, `ExportToolbar.tsx`)、およびフロントエンドユニットテスト (`audioUtils.test.ts`) を実装し全テスト通過。
- **Phase 6 完了**: Space キーショートカット・モバイルヘッダー調整、Playwright E2E テスト (`web/e2e/studio.spec.ts`) と実画面スクリーンショット検証、`README.md` を作成し、Python ユニットテスト・Vite ビルド・Vitest・Playwright E2E すべてグリーンを確認。
- **Cloudflare Wrangler 対応**: `web/wrangler.jsonc`（Workers Static Assets / SPA フォールバック設定）と `wrangler` 依存・`npm run deploy` スクリプトを追加し、`wrangler deploy --dry-run` で検証。
- **Colab ワーカー改善**: `downloader.py` で利用可能な JS ランタイム（`deno` / `node` / `bun`）を検出して `yt-dlp --js-runtimes` を自動付与、`main.py` で `CalledProcessError` の `stderr` をログ・`job.error` に記録し、各ステップの進捗ログ出力（`flush=True`）を追加。
