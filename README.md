# Orderflow Agent

AI Business Operations Agent **prototype**：把非結構化的報價／採購需求（Email、Webhook）轉成可審核、可追溯的正式報價單。

> Personal Project / Prototype。所有公司、客戶、產品皆為模擬資料。

## 流程

需求接收（source ID）→ LLM Structured Output 擷取 → Schema 驗證 → 程式化業務規則 → 待審核 → Approver 核准 → 建立報價單；每一步寫入 Audit Log。

- **LLM 只做「非結構化 → 結構化」**，規則、權限、交易建立都由程式負責。
- **Idempotency**：`requests.source_id`、`quotes.request_id` 皆為 DB UNIQUE；重送與重複核准不會產生第二筆。
- **狀態轉換**皆為 compare-and-set（`WHERE status = <前置狀態>`），併發時不覆蓋。
- **RBAC**：sales（業務，只看自己客戶）／approver（主管，核准、指派客戶、規則設定），越權嘗試記錄為 Authorization Failure。
- **Retry / Timeout**：OpenAI API timeout 60s、SDK 自動重試 2 次；最終失敗標為 `failed`，可手動重試。

細節見 [`docs/discovery.md`](docs/discovery.md)、[`docs/domain.md`](docs/domain.md)、[`docs/decisions.md`](docs/decisions.md)。

## 技術

Nuxt 4（Nitro API + Vuetify 後台）、TypeScript、Zod、Drizzle ORM、Postgres（Neon）、OpenAI SDK（Structured Outputs）、Vitest。

## 本機開發

```bash
pnpm install
cp .env.example .env          # 填入 DATABASE_URL、OPENAI_API_KEY
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## 測試

```bash
pnpm test                                             # 單元測試（規則、狀態機）
TEST_DATABASE_URL=postgres://.../orderflow_test pnpm test  # 加上 Postgres 整合測試（併發核准、Idempotency）
```

整合測試需要已 migrate + seed 的獨立資料庫。

## 評估

```bash
pnpm eval            # 跑 eval/dataset.json 全部案例（會呼叫 OpenAI）
pnpm eval C01 C08    # 只跑指定案例（不覆寫報告）
```

- 資料集：`eval/dataset.json`（32 封模擬詢價信＋人工標準答案）
- 自動報告：`eval/REPORT.md`（每次完整執行覆寫）；原始紀錄：`eval/runs/`（不進版控）
- 3 次執行的整理與失敗分析：`eval/FINDINGS.md`
