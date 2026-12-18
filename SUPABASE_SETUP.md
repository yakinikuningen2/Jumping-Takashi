# Supabaseの設定と公開手順

対象：Jumping Takashi / `https://jumping-takashi.vercel.app/`

**2026-12-18の本番対応**：コース形式2の追加SQL `supabase/migrations/202612180001_dynamic_courses.sql` を本番に適用し、共通ゲームルールを同期した `course-api` を再デプロイしました。旧形式1と既存バージョンは保持します。SQLの形式1・2の受け入れ、不正周期の拒否、RLS、匿名書き込みと直接投稿RPCの拒否を本番で確認しました。APIは未ログイン一覧取得200、未ログイン投稿401です。Googleアカウントでの実投稿は今回の本番スモークテストでは行っていません。

接続先は `https://kmusrwzsyvejrlzdewjz.supabase.co` です。公開URL・公開キーは `.env.local` に設定済みです。既存のGoogle設定とSecretsを変更せず、所有者がログイン済みのCLIで上記の本番対応を実施しました。以下は新しい環境を構築する場合の手順です。公開キーだけでは管理操作はできません。

## 動的コース対応の更新手順

対象プロジェクトでは追加SQLも適用済みのため、**初回SQLや追加SQLを再実行しないでください**。SQL Editor／`db query`による適用とCLIのマイグレーション履歴は別です。履歴を確認せずに `db push` で二重適用しないでください。別環境では初回SQL、追加SQL、API更新、フロント公開の順に実施します。追加SQLはトランザクション内で実行し、既存コース・クリア記録を削除しません。

```powershell
# 初回SQL済み・追加SQL未適用の別環境だけで実行
npx.cmd --yes --package=supabase supabase db query --remote=対象プロジェクトID --file supabase/migrations/202612180001_dynamic_courses.sql --yes
node scripts/sync-edge.mjs
npx.cmd --yes --package=supabase supabase functions deploy course-api --remote=対象プロジェクトID --use-api --yes
```

本番と同じURL・公開キーの `.env.local` を使い、`node scripts/smoke-community.mjs` で一覧200・未ログイン投稿401を確認できます。このスクリプトは手動実行専用で、ゲーム起動時には呼びません。データを作成しません。

DBの確認SQLは `supabase/checks/dynamic-readonly.sql` です。所有者接続からREAD ONLYトランザクションでservice_role専用の検証関数を呼び出します。`db query --file supabase/checks/dynamic-readonly.sql --remote=対象プロジェクトID --yes` で実行します。CLIの `--read-only` 接続ロールには検証関数の実行権限がないため、このファイル自体がREAD ONLYを指定します。権限を追加する必要はありません。

## 1. データベースを作成

1. [対象プロジェクトのSQL Editor](https://supabase.com/dashboard/project/kmusrwzsyvejrlzdewjz/sql/new) を開きます。
2. このフォルダーの `supabase/migrations/202612060001_community_courses.sql` をエディターで開き、**全文**をコピーします。
3. Supabaseの新規SQLクエリへ貼り付け、Runを押します。既存の公式コースやローカルセーブには触れません。
4. Table Editorで `courses`、`course_versions`、`community_profiles` などのテーブルができていることを確認します。全テーブルにRLSを設定し、ブラウザからの直接書き込みを拒否するSQLを含んでいます。RLSを無効化しないでください。

この初回SQLは一度だけ適用します。既に適用した場合は、同じSQLを繰り返し実行しないでください。CLIでマイグレーション管理をする場合は、SQL Editorとの二重適用を避けてください。

## 2. Googleログインを設定

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作成または選択します。
2. Google Auth Platformでアプリ名・連絡先・対象ユーザーを設定します。外部向けアプリでテスト中の場合は、自分のGoogleアカウントをテストユーザーに追加します。
3. OAuthクライアントを「ウェブアプリケーション」として作成します。
4. 承認済みのJavaScript生成元に `https://jumping-takashi.vercel.app` を登録します。ローカルでログインも確認する場合は `http://localhost:5173` と `http://127.0.0.1:5173` も追加します。
5. **承認済みのリダイレクトURI**には、ゲームのURLではなく次を登録します。

   ```text
   https://kmusrwzsyvejrlzdewjz.supabase.co/auth/v1/callback
   ```

6. Supabase → Authentication → Sign In / Providers → Googleを開き、有効にします。GoogleのClient IDとClient Secretを入力して保存します。この秘密情報はSupabase管理画面内だけに入力し、フロントエンドやGitHubには入れません。
7. Authentication → URL ConfigurationでSite URLを次にします。

   ```text
   https://jumping-takashi.vercel.app/
   ```

8. Redirect URLsに次を登録します。下書きに戻るためのクエリ付きURLも許可します。

   ```text
   https://jumping-takashi.vercel.app/**
   http://localhost:5173/**
   http://127.0.0.1:5173/**
   ```

9. 匿名ログインは有効にする必要がありません。メール・電話番号ログインもゲームでは使用しません。Google側がテスト公開の間は登録済みテストユーザーだけがログインできる場合があるため、一般公開前にGoogle側の公開状態も確認します。

公式コース、投稿コースの閲覧・プレイ、制作・テストプレイはログイン不要です。ログイン画面は、アカウント操作や投稿・いいね・投稿管理でのみ使用します。`file://` からのGoogle認証は使用せず、公開サイトかVite開発サーバーから操作します。

公式資料：[Google認証](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)、[リダイレクトURL](https://supabase.com/docs/guides/auth/redirect-urls)。

## 3. 投稿APIを公開

このフォルダーをPowerShellで開き、Node.jsが利用できる状態で順番に実行します。Supabase CLIのログインは表示される案内に従って自分で行ってください。

```powershell
npm.cmd install
npx.cmd supabase login
node scripts/sync-edge.mjs
node scripts/setup-supabase-secrets.mjs
npx.cmd supabase secrets set --project-ref kmusrwzsyvejrlzdewjz --env-file .env.supabase.local
npx.cmd supabase functions deploy course-api --project-ref kmusrwzsyvejrlzdewjz
```

`setup-supabase-secrets.mjs` は、ブラウザID等のハッシュ化に使うランダムな `ACTOR_SALT` と、許可する公開元 `ALLOWED_ORIGINS` を `.env.supabase.local` に保存します。既存ファイルがある場合は上書きしません。このファイルはGit対象外・配布ZIP対象外です。画面へ秘密値を表示する必要はありません。

CLIによるSecrets登録の代わりに、Supabase → Edge Functions → Secretsで、このファイルの `ACTOR_SALT` と `ALLOWED_ORIGINS` をそれぞれ登録しても構いません。`ALLOWED_ORIGINS` はカンマ区切りです。VercelのプレビューURLやLive Serverからオンライン機能を試す場合は、その**正確なorigin**も追加します（例：`http://127.0.0.1:5500`）。公式プレイ・ローカル制作にはこの登録は不要です。

`SUPABASE_SERVICE_ROLE_KEY` と `SUPABASE_URL` はSupabase Edgeの実行環境に提供される値を利用します。管理キーをViteやVercelのフロント用環境変数へ設定しないでください。新しい公開キーを使えるよう `supabase/config.toml` の `verify_jwt=false` とし、保護操作ではAPI内で `Auth.getUser()` による本人確認を行っています。この設定だけを見て認証処理を削除しないでください。

公開先は次です。

```text
https://kmusrwzsyvejrlzdewjz.supabase.co/functions/v1/course-api
```

公式資料：[Edge Functionsの認証](https://supabase.com/docs/guides/functions/auth)、[サーバー環境変数](https://supabase.com/docs/guides/functions/secrets)。

## 4. Vercelの環境変数と再公開

Vercel → 対象プロジェクト → Settings → Environment Variablesへ、次の値を設定します。Productionに適用し、必要ならPreview / Developmentにも設定します。

| 名前 | 値 |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://kmusrwzsyvejrlzdewjz.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 提供いただいた `sb_publishable_` で始まる公開キー |
| `SITE_URL` | `https://jumping-takashi.vercel.app/` |

`ACTOR_SALT`、Google Client Secret、service_roleキーはここへ追加しません。フロント用の `VITE_` 変数はビルド成果物に含まれます。

Build Commandは `npm run build`、Output Directoryは `dist`、FrameworkはViteのままです。保存した後、Deploymentsから**新しいビルドでRedeploy**してください。環境変数はビルド時に埋め込むため、設定を保存するだけでは既存の公開ファイルは更新されません。

別PCでソースを使う場合は `.env.example` を `.env.local` にコピーし、上のURL・公開キーを入力します。現在の作業フォルダーでは設定済みです。

## 5. 公開後の確認

1. ログアウト状態で公式コースをプレイします。ブラウザ開発者ツールのNetworkを `supabase` で絞り込み、起動・公式プレイ中の通信が0件であることを確認します。
2. 「コースをつくる」で編集・下書き保存・複製・テストプレイをします。ここでもSupabase通信は0件です。クリアできないコースはテスト前の探索で拒否します。
3. クリア後、編集画面の「投稿」からGoogleログインし、ユーザー名を設定して制作へ戻り、投稿します。投稿時だけコースとクリア履歴を再送し、APIが実際のルールで再検証します。
4. 投稿後の固有URLを別ブラウザまたはログアウト状態で開き、そのままプレイできることを確認します。正解は一覧・共有文・APIレスポンスに含みません。
5. リトライしても人数が増えず、初回クリアでのみクリア人数が増えること、同じアカウントのいいねが重複しないことを確認します。集計処理が失敗してもプレイ自体は止めません。
6. マイコースから編集・再クリア・新バージョン投稿を行い、過去バージョンのURLと人数が残ることを確認します。非公開化すると一般一覧とAPIから取得できなくなります。既に読み込まれたデータやブラウザキャッシュから回収することはできません。
7. Supabaseをブラウザのリクエストブロック等で遮断しても、公式コースと制作・下書き・テストプレイが利用できることを確認します。

## 無料枠を抑える構成

| 操作 | Supabase通信 |
| --- | --- |
| 通常の起動・タイトル・公式コース・設定・公式セーブ | 0件。SDK・Authを初期化しません |
| 制作・下書き保存・複製・削除・探索・テストプレイ | 0件。すべてブラウザ内で実行 |
| 公開一覧・検索・ページ移動 | 未キャッシュのページだけ1回。PCは6件、狭い画面は2件 |
| 公開詳細・共有URL | 未キャッシュの詳細だけ1回 |
| 投稿コースを初めて飛ぶ | 1回。初回参加を記録し、短命チケットを取得 |
| 同じコース・バージョンのリトライ | 有効なチケットがあれば0件。失敗履歴は送信しません |
| 初回クリア | 履歴検証・クリア記録の1回。確認後の同バージョン再プレイは0件 |
| 投稿・いいね・管理・プロフィール変更 | ボタン操作時だけ。Google認証が必要 |

上の回数はアプリからのAPI呼び出し数です。初めてのoriginへのCORSプリフライト、ログイン/OAuth、必要時のトークン更新、API内部のDB/Auth呼び出しは別です。無料枠の無消費や上限内での稼働を保証するものではありません。

- 公開ページ・詳細のローカルキャッシュは2分、最大12件・128 KiB。同時の同一リクエストもまとめます。読み取りによる定期更新はありません。非公開・アカウント情報は永続キャッシュしません。
- Google Authはアカウント操作まで遅延初期化します。匿名ユーザー作成、トークンの自動定期更新、ポーリング、Realtime、Cron、ウォームアップ通信はありません。既存セッションの更新は明示的なオンライン操作で必要になった時だけ行います。
- サムネイルはコースJSONから端末内でSVG生成します。Supabase Storageへの画像保存やダウンロードはありません。
- コースJSONはバージョンごとに1回だけ保存します。プレイチケットにコースや正解を複製しません。クリアの選択列はリクエスト中だけ検証し、DBに保存しません。
- 人数・いいね数は一意制約を使う更新と同じトランザクションで集計し、一覧で毎回全プレイ記録を数え直しません。公開読み取りのレート制限はEdgeメモリで行い、DBへアクセス制限用レコードを書きません。更新操作にはDB側の制限を使います。
- 有効なチケットは同じブラウザ・コース・バージョンで再利用します。期限切れ時には新たな通信が必要です。SQLの一意制約でも人数の重複を防ぎます。
- 更新操作時に低頻度で古い制限レコード（2日超）・期限切れチケット（失効後1日超）を掃除します。定期ジョブは使いません。利用が止まった後に残る短命レコードは、次の操作時まで残る場合があります。
- 下書き20件、範囲128マス、2〜8回・2〜4択、仕掛け24個、コース名40文字・説明240文字、リクエスト64 KiB。投稿は1アカウント累計50コース、1コース30バージョン。削除は非公開の論理削除で、累計上限は減りません。
- 人数はブラウザIDとバージョンの組を基準にします。ログイン前後の同一ブラウザは同じ参加者です。別端末・ストレージ削除後は別参加者になるため、実人数の完全な識別や不正な大量アカウントへの完全な対策にはなりません。いいねはAuthユーザーIDで1件に制限します。
- 公開読み取り制限はEdge実行インスタンスごとで、厳密な全体制限ではありません。大規模な悪用や急増に対しては追加のゲートウェイ制限等が必要です。ダッシュボードのUsageで実際の容量・転送量を確認してください。

## 通報と管理者

一般プレイヤーはコース詳細の「通報」を利用できます。管理者は自分のGoogleログイン後、アカウント画面の「通報の管理」から問題のあるコースを管理者非公開にできます。通常の制作者はこの制限を解除できません。通報の本文やブラウザ識別子は一般公開しません。

管理者は初回ログイン後、Supabase Authentication → Usersで自分のUUIDを確認し、SQL Editorで次を実行します。ブラウザから管理者権限を取得する経路はありません。

```sql
update public.community_profiles
set is_admin = true
where user_id = 'ここを自分のユーザーUUIDに置き換える';
```

アカウント画面を開き直して権限を再取得します。通報管理は最新50件を取得して端末内でページ分割します。それ以前の通報は管理者用SQL Editorで確認できます。論理削除されたコースや古いバージョンを恒久削除する場合は、必要な記録の保持方針を決めてから管理してください。通常のUI編集では過去の集計を消しません。

## 開発時の確認とファイル構成

```powershell
npm.cmd test
npm.cmd run verify:stages
npm.cmd run build
```

- `src/game.ts`：既存の純粋なゲームルール。公式・制作・サーバー検証で共用。
- `src/course-schema.ts`：コース形式・上限・探索・履歴再実行。
- `src/course-drafts.ts`：下書き・編集履歴・ローカルのクリア確認。
- `src/community.ts` / `community.css`：エディター・一覧・管理・アカウントUI。
- `src/community-api.ts` / `course-cache.ts`：遅延認証・公開API・キャッシュ・参加記録の重複抑制。
- `supabase/migrations/`：テーブル・RLS・一意制約・サービス専用の更新関数。
- `supabase/functions/course-api/`：認証、データ検証、クリア再検証、投稿・閲覧・管理API。
- `supabase/functions/_shared/`：同期スクリプトで生成する共通ルールのコピー。

VitestではPGlite上の実際のPostgreSQLへSQL全体を適用し、RLS・GRANT・一意制約・更新処理を実行します。Edgeハンドラーは差し替え可能なDB/Authで認証・不正データ・偽クリア・権限エラーを検証します。EdgeアダプターもTypeScript strictで検査します。これは公開Supabase環境でのGoogle認証や実際のEdgeデプロイを実行したことを意味しません。

サーバーは提出された全選択を実際のルールで再実行し、正確にクリアすることを検証します。改変されたクライアントと本当に人間がプレイした操作を完全に区別する仕組みではありません。正解ルートをDBや一般プレイヤーへ渡さず、編集した内容は毎回サーバーでも検証します。
