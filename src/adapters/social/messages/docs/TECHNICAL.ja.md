# 技術リファレンス

メッセージは、個人間・グループ・クラスの非公開会話、ルーム単位の暗号鍵、送信、履歴の照合を定義します。

## インターフェース

### HTTP API

以下のパスは `/api/v1/social/messages` からの相対パスです。JSON 応答は `{ data: ... }` 形式です。ただし鍵の引渡し確認は本文のない `204` です。ルーム操作にはメンバー資格、またはセキュリティ節に定義する限定的な外部認可が必要です。

| メソッド   | パス                                       | 入力と結果                                                                                                                                 |
| ---------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| GET        | `/ping`                                    | 認証不要の利用可否確認、`200 { data: { ready: true } }`。                                                                                  |
| GET        | `/users/lookup?q=…&limit=…`                | 送信可能な宛先プロフィールと `canDirectMessage`、`requiresApproval`。                                                                      |
| GET        | `/rooms`                                   | アカウントのルーム、メンバー、最新メッセージ、未読数、アクセス状態。                                                                       |
| POST       | `/rooms`                                   | `{ handles, title?, kind? }`。新規作成は `201`、再利用は `200`、承認待ちは `202 { data: { requiresApproval: true, requestId, status } }`。 |
| GET        | `/requests`                                | 受信したメッセージリクエストと送信者プロフィール。                                                                                         |
| POST       | `/requests/:id/approve`                    | `200` と個人間ルーム。受信者のみ。                                                                                                         |
| POST       | `/requests/:id/reject`                     | `200` と `{ status: "rejected" }`。受信者のみ。                                                                                            |
| GET        | `/rooms/:id`                               | ルーム、プロフィール付きメンバー、`isArchived`、`canSend`、`pendingRequest`。                                                              |
| PATCH      | `/rooms/:id`                               | クラスルームの `{ avatarKey }`。メンバー資格と教師または管理者ロールが必要。                                                               |
| GET        | `/rooms/:id/messages?before=…&limit=…`     | メッセージと送信者・配信・既読・リアクション情報。`data` と同階層に `pendingRequest`。                                                     |
| POST       | `/rooms/:id/messages`                      | `{ ciphertext, iv, authTag?, contentType?, operationId? }`、`201` と保存済みメッセージ。                                                   |
| POST       | `/rooms/:id/messages/:messageId/reactions` | `{ emoji, active? }`。真偽値を指定して状態を設定、省略時は反転し、`{ active }` を返す。                                                    |
| POST       | `/rooms/:id/read`                          | `{ readAt? }`。既読時刻を単調に更新。                                                                                                      |
| GET / POST | `/rooms/:id/typing`                        | 入力中の他メンバー。`{ typing, ttlSeconds? }` で更新（既定 8、範囲 1〜30 秒）。                                                            |
| POST       | `/rooms/:id/members`                       | `{ handle }`。ルームの所有者または管理者。                                                                                                 |
| DELETE     | `/rooms/:id/members/:handle`               | 本人の退出または所有者による除外。                                                                                                         |
| POST       | `/rooms/:id/key-contribution`              | キーリングへの引渡し用 `{ keyContribution: { id, value, metadata } }`。                                                                    |
| POST       | `/rooms/:id/key-contribution/acknowledge`  | 鍵の永続的な引渡しを確認。                                                                                                                 |
| GET / POST | `/emoji-usage`                             | アカウントの頻用絵文字（`limit`）。`{ emoji }` で使用数を加算。                                                                            |

`/ping` と明示的な外部認可を除き、認証済みユーザーセッションを使用します。主なエラーは `400 bad_request`、`403 forbidden` または `not_member`、`404 not_found`、`409 invalid_state`、`chat_archived`、`delivery_conflict`、`room_key_already_delivered`、`503 flow_unavailable` です。不正な操作 ID、既読時刻は `400` になります。

### ケイパビリティ契約

| ケイパビリティ・フロー                                            | 契約                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `social:messagesUiClient`                                         | ブラウザー：`listRoomMessages(roomId, options)`（サーバーの最新 50 件）、`openPrivateRoom(payload, options)`、`sendRoomMessage(roomId, input)`。元の `Response` を返し、ルーム ID をエンコードし、書き込みは JSON で送信し、アクセスオプションを渡す。 |
| `social:messages:resolveGroupChatUrl`                             | `{ usernames, title?, createdByAccountId?, allowSingleMember?, reuseExisting?, roomId?, source? }` → `{ roomId, url, reused }`。                                                                                                                       |
| `social:messages:sourceBinding`                                   | `bind(input)` / `release(input)`、`input = { roomId, actorAccountId, sourceType, sourceId }`。                                                                                                                                                         |
| `social:messages:resolveRoomMembership`                           | `{ roomId, requesterAccountId }` → `{ authorized, memberAccountIds }`。アーカイブされていないメンバーのみに有効なアカウント ID を返す。                                                                                                                |
| `social:messages:deleteChatroom`                                  | `{ roomId, actorAccountId }` → 完了。認可されていればルームと関連レコードを完全に削除。                                                                                                                                                                |
| `social:messages:appendRoomEvent`                                 | `{ roomId, actorId, eventType, subjectAccountId, subjectHandle?, subjectDisplayName?, details? }` → 保存済みルームイベント。                                                                                                                           |
| `social:messages:authorizeExternalRoom`                           | `authorize` ステージに `{ request, roomId, source, operation }` を渡す。一致する認可が正確に 1 件の場合のみアクセスを許可。                                                                                                                            |
| `social:messages:resolveExternalAuthors`                          | `resolve` ステージに `{ roomId, source, subjects }` を渡し、対象に一致する `subject`、`displayName`、任意の `avatarKey` を持つ著者レコードを返す。                                                                                                     |
| `messages:formatRoomEvent`                                        | ブラウザーフロー。`format` プロバイダーは担当イベント種別に対する翻訳済み `data.text` を提供。                                                                                                                                                         |
| `messages:compose-room-actions` / `messages:activate-room-action` | ルーム操作の提供と実行を行うブラウザー拡張フロー。`placement: "after-header"` はヘッダー直下のバナー。                                                                                                                                                 |

ブラウザーは `uiCtx` でケイパビリティを解決します。サーバー統合は公開コンテキストのケイパビリティとフローを使用し、アダプター内部やデータベースへ直接アクセスしません。ブラウザープロバイダーは `ui:scopedActions` から自身の操作を登録します。バインドされた関数はプロバイダーが有効な間のみ利用できます。

## 設定

- `DATA_ENCRYPTION_KEY` はルーム鍵をラップするための永続的なサーバー秘密情報です。設定がなければプロセス内の代替秘密情報が使用され、再起動後には復元できません。
- Social Gateway、メッセージアダプター、および宣言済み依存コンポーネントを有効にします。所有コンポーネントの無効化中はケイパビリティを利用できません。
- 表示と定型文はアカウント設定を使用します。スタイルは標準、吹き出し、IRC です。キーリングのスコープは Social Messages です。
- オフライン画面遷移には検証済みアカウント・セッション、準備済み UI 素材、キャッシュ済みルーム一覧が必要です。履歴の閲覧には暗号化済み履歴と利用可能な鍵が必要です。

## 動作

### ルームのライフサイクル

個人間メッセージには、公開状態で互いにブロックしていないプロフィールと、相互フォローまたは承認済みのペア単位リクエストが必要です（権限のある管理者は検査を迂回できます）。リクエストのみではルームを作成しません。承認時に個人間ルーム、鍵、メンバーを作成または解決し、拒否時はリクエストを終了します。アーカイブ済み個人間ルームには送信できません。一方が退出しても残ったメンバーには履歴が残り、新たに会話を開くと別の個人間ルームを作成できます。関係情報は Social Gateway の `GET /api/v1/social/users/:handle/relationship` で取得できます。

グループ解決ではユーザー名を正規化して重複を除き、既定で 2 件以上のアカウントを必要とします（`allowSingleMember` 指定時は 1 件）。指定済みの既存 `roomId` はメンバー完全一致による再利用より優先され、指定済みルームが存在しない場合や `reuseExisting: false` ではグループを作成します。既存ルームのタイトルとメンバーは置換しません。新規グループは鍵とメンバーを初期化してからソースを紐付けます。失敗時は不完全なルームを削除し、後処理の失敗も伝えます。

ソース識別子は排他的な `{ sourceType, sourceId }` です。作成者やメンバーは未紐付けルームを取得でき、同じペアの繰り返し紐付けは冪等です。並行処理は条件付き更新で調停します。競合ソースは `source_conflict` となり、解放は一致するペアのみに適用されます。有効な管理者も紐付けを解放できます。削除の権限はルーム作成者、唯一の残存メンバー、または有効な管理者にあります。

メンバー変更と受動的な `member_joined`、`member_left` イベントは `application/vnd.cognis.room-event+json` として一緒に保存されます。プロバイダーは中立的なイベント情報を提供し、翻訳済み表示を担当します。宛先選択は共通検索を `category: "user"`、`typeFilter: "user"` に限定します。Notify はカテゴリー `messages`、`actionUrl: /messages/<room-id>` で他のメンバーへ通知します。ルームのミュートと通知設定に従い、同一メッセージの再送処理で通知を重複させません。

### 送信とオフライン状態

`send-message` フローは暗号文、IV、任意のタグ、コンテンツタイプを保存します。`operationId` はメッセージ ID として使われる任意の安定した UUID で、同一条件の再試行では保存済み結果を返し、送信者・ルーム・ペイロードの相違は競合となります。履歴は作成時刻の降順、`before` は排他的カーソルで、取得上限は永続化済みレコードに適用します。受信リクエストの承認待ち履歴は空です。

アカウント単位のオフラインバッファーは既存ルームの暗号化メッセージ、明示的なリアクション状態、既読通知を扱います。入力状態、ルーム作成、メンバー・鍵管理、通話には接続が必要です。バッファー投入前に本文を暗号化し、平文・鍵・資格情報は含めません。送信待ち行は操作 ID を維持し、既読時刻は単調に進みます。共通バッファーの制限はコンポーネント横断で適用し、再送時に認可と同意を検査します（[認証](/docs/gateways/auth/technical)）。準備中の操作はアカウント・セッション変更時に取り消し、同じ所有者のオンライン変更は待機キューに従います。

下書きはルームとページのライフサイクルに属します。完了確認または永続キューへの登録後に送信対象の版だけを消去し、送信中の新規編集は保持して二重送信を防止します。送信成功後の更新失敗で操作を失敗扱いにしません。失敗した変更は自動再試行せず、現在のエラーと既読確認失敗のみ翻訳済み案内を表示し、失効したエラーは無視します。

### 履歴とレンダリング

スコープ付きブラウザークライアントは取得応答に `x-cognis-read-source` を設定します。

| 値       | 照合権限                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------- |
| `live`   | 新しい通信。確認済みの範囲でメタデータの更新や削除の確定が可能。                               |
| `shared` | 開始済み通信への参加。未取得の古い履歴は補完できるが、保持行の削除やメタデータの上書きは不可。 |
| `cached` | 保存・復元した応答。`shared` と同じ制限。空キャッシュはサーバー履歴の終端を証明しない。        |

最新取得は公開・要求の識別子で順序付けし、遅れた最新取得で新しい状態を置換しません。明示的な履歴ページはメッセージ ID で統合します。ページ件数とカーソルはサーバーレコードのみから求め、満杯ページは最古の同一時刻にある省略行の不存在を証明しません。ライブ履歴の欠落は公開前に補います。確認済みリアクションとサーバー取得はビュー単位の順序を共有し、新しいメタデータを保持します。送信待ち投影は独立した順序を持ち、古い応答で復活したり確認済み行を上書きしたりしません。ソースを含む署名により、ペイロードが同じでも新しい応答はメタデータを照合できます。変更のない取得でも順序は進み、取得中の応答に対してカバレッジを統合し不要になれば破棄します。

スレッドビューはルーム、アカウント、鍵、スタイル、コンテナーに紐付きます。不一致のレンダリングは `{ obsolete: true }` を返し、開く操作、変更操作、更新の呼び出し元は後続取得、既読通知、入力状態、エラー案内を実行しません。DOM 照合は新着、リアクション、既読情報の更新に対して変更されないテキストノード、選択方向・オフセット、メッセージをまたぐ選択を維持します。変更された文字列はブラウザー標準の選択動作に従います。以前の履歴ページは保持され、スクロール時は最初に見える行の位置を維持し、末尾付近では新着に追従します。確認済み・送信待ちのリアクションは対象ページの再取得失敗時も表示されます。

キー付き DOM の照合では保持行を移動する前に不要な兄弟ノードを削除します。部分更新は祖先のマークアップスナップショットを無効化し、送信者のアバターキーの変更は、そのアバター領域だけを無効化します。既読者のアバターはアカウント、ハンドル、表示名、アバターキーで識別します。キーの変更・削除時は該当アバターだけをプロフィールレンダラーで再取得し、他の既読者のアバターと選択中の本文を保持します。履歴の先頭追加と末尾追従以外では、DOM 更新後に保持行のビューポートからのオフセットを測定し、ブラウザーのスクロールアンカーを考慮して差分だけを補正します。全体レンダラーとリアクション選択は集計とホバー表示を共有し、正規化した絵文字キーで件数と反応者をまとめる際に入力のリアクションレコードを変更しません。

HTML 風の入力は文字列として扱い、対応する Markdown と改行を保持し、長い連続文字列を折り返してルームの完全なタイトルへのアクセスを維持します。コンパクトなサイドバーとスクロールは Composer が管理し、ルーターのシグナルが Composer、表示更新、チュートリアル登録の範囲を制限します。

## セキュリティ

本文にはサーバー生成の 32 バイトのルーム鍵とクライアント側 AES-GCM（12 バイト IV、認証タグは別途保存される場合を除き 16 進数暗号文に含まれる）を使用します。データベースには暗号文と IV を直接保存します。本文ではなくルーム鍵を、`DATA_ENCRYPTION_KEY` と `social:messages:room:<id>` から導出した鍵でさらにラップします。中立的な履歴イベントは暗号化済みユーザーメッセージではなく JSON メタデータです。

エンドツーエンド暗号化や前方秘匿性は提供しません。ラップ用秘密情報とデータベースへのアクセスを持つサーバーは本文を復号できます。メンバー、送信者、時刻、暗号文長はサーバーから確認できます。HTTPS は通信を保護し、再起動後の復元には秘密情報の永続管理が必要です。

通常の鍵は `chatroom:<roomId>:key` で引き渡され、メンバーの引渡し確認までは請求可能です。確認後の請求は `409 room_key_already_delivered` になります。キーリングの解除・検証が復号を制御し、解除をキャンセルしても別の保存要求は発生しません。解除に成功するとルームプレビューと履歴を更新します。

外部アクセスには認可ヘッダー、正確に紐付いたソース、空でない `subject` と一致する `sourceType`、`sourceId` を持つ認可が正確に 1 件必要です。`displayName` は任意です。`operation` は履歴・一時鍵が `read`、送信が `write` です。外部鍵は `no-store` でメモリー内のみ保持し、ルーム管理・メンバー変更・リアクション・入力状態はアカウント認証が必要です。新たな外部メッセージは認可された名前を保持し、過去の外部送信者は著者解決フローを通じて取得します。不明・曖昧な認可は拒否し、メッセージ無効化中は認可インターフェースを利用できません。

## リファレンス

- [HTTP ルート](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/index.ts)、[ルームルート](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/room/index.ts)、[リクエストルート](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/requests/index.ts)。
- [保存レコードの型](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/types.ts) と [スキーマ](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/schema.ts)。
- [ブラウザークライアント](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/client.js)、[オフラインクライアント](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/offline-client.js)、[履歴統合](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread/data.js)、[DOM 照合](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread/dom.js)。
- `messages` ガイドはログイン済みユーザーの `/messages` とルームのサブパスに対応し、コンパクトなルーム選択・ルーム管理は対象が見える場合に限ります。[ガイド定義](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/guides.js) と [チュートリアル契約](/docs/tutorials) を参照してください。
