# Decisions（ADR）

## ADR-001 技術棧

- **決定**：Nuxt 4（Nitro server API + 審核後台 UI）、TypeScript strict、Zod、Postgres（Neon）、Drizzle ORM、OpenAI SDK（預設模型 `gpt-5-mini`，可由 `NUXT_LLM_MODEL` 覆蓋）。
- **原因**：單一 repo 同時提供 API 與後台，降低 Demo 部署成本；Postgres 原生 UNIQUE constraint 可直接保證 Idempotency；與作者既有 Nuxt 專案一致。
- **替代方案**：NestJS（分層完整但開發量大）、Firestore（無原生 unique constraint，需以 doc ID + transaction 模擬）。

## ADR-002 資料庫主機

- **決定**：Neon 免費方案。
- **原因**：閒置時 scale to zero 而非停用專案，適合低流量 Demo。
- **Driver**：使用標準 `pg`（TCP）而非 Neon HTTP driver，同一份程式可連本機 Postgres 做整合測試；部署目標需為 Node runtime（非 edge）。
- **風險**：免費額度與冷啟動延遲以 Neon 官方公告為準；冷啟動會影響首次請求延遲，量測時需註明。

## ADR-003 Demo 入口

- **決定**：以網頁表單模擬 Webhook；表單送出後走與 `POST /api/webhooks/requests` 完全相同的處理流程。
- **原因**：Demo 容易操作、可控制 rate limit；真實 Email 收信列為後續。

## ADR-004 LLM 職責邊界

- **決定**：LLM 只負責「非結構化文字 → 擷取 Schema」；業務規則、權限、交易建立全部由程式處理。
- **原因**：AI 不取代必要的業務規則；高風險操作需人工確認。

## ADR-005 同步處理 vs 背景佇列

- **決定**：Webhook 在同一個請求內完成擷取與規則檢查（同步處理）。
- **原因**：Demo 規模小，省去佇列基礎設施；回應即帶最終狀態，方便展示。
- **代價與補救**：處理中途程序被終止時，需求會停在 `received`。超過 5 分鐘未更新者，Operator 可透過「重試」先標為 `failed`（Infrastructure Failure）再重新處理。正式環境應改為持久化佇列 + 租約。

## ADR-006 Demo 身分

- **決定**：不做登入，訪客在登入頁從種子資料的 Demo 使用者（業務、主管）中選一個，id 存於 httpOnly cookie；角色一律由伺服器從 DB 讀取。
- **限制**：任何訪客都能選 Approver，這是 Demo 的刻意設計，用來展示 RBAC 與 Audit Log；正式環境需接真實身分驗證。Webhook 端點未驗簽章，僅以 rate limit（每 IP、全站每日上限）保護 LLM 成本。
