# Discovery：報價／採購需求處理

> 本專案為 Prototype / Personal Project。情境、公司、客戶與產品資料皆為**模擬資料**，不代表任何真實客戶。

## 1. 情境

模擬對象：一家 B2B 工業零件經銷商（以下稱「經銷商」）。客戶透過 Email 寄送詢價／採購需求，內容為非結構化文字（自由格式、可能夾雜表格、口語描述、缺漏欄位）。

### 角色

| 角色 | 說明 |
|---|---|
| 客戶 | 寄送詢價／採購需求 |
| 業務助理 | 閱讀需求、查產品主檔與價格、建立報價單草稿 |
| 業務主管 | 核准報價（尤其是折扣、急單、大額） |
| ERP | 正式報價單／訂單的系統紀錄（本專案以模擬資料表代替） |

## 2. 現況流程（As-is）

```mermaid
flowchart LR
  A[客戶寄出 Email] --> B[業務助理人工閱讀]
  B --> C[查產品主檔 / 價目表]
  C --> D{資料齊全?}
  D -- 否 --> E[回信詢問客戶] --> B
  D -- 是 --> F[手動輸入 ERP 報價單草稿]
  F --> G[主管核准]
  G --> H[寄出報價]
```

### 痛點

- 人工閱讀與轉錄耗時，且同一份需求可能被重複處理（轉寄、重送）。
- 品項編號、數量、交期在轉錄時容易出錯，錯誤到核准階段才被發現。
- 業務規則（最低訂購量、交期、價格底線）靠個人經驗判斷，不一致。
- 沒有完整處理歷程，事後無法追查「誰在何時改了什麼」。

> 以上痛點為情境設定，非實際訪談或量測結果。

## 3. 目標流程（To-be）

```mermaid
flowchart LR
  A[需求接收<br/>Webhook / 表單] --> B[LLM 結構化擷取]
  B --> C{Schema 驗證}
  C -- 失敗 --> R[needs_review]
  C -- 通過 --> D[程式化業務規則]
  D -- 違規 --> R
  D -- 通過 --> P[pending_approval]
  R -- 人工修正 --> D
  P -- approver 核准 --> T[建立正式報價單<br/>approved]
  P -- 駁回 --> X[rejected]
```

分工原則：**LLM 只負責「非結構化 → 結構化」**；格式由 Schema 驗證、正確性由程式化業務規則判斷、正式交易由人員核准。

## 4. 成功指標（評估目標，非成果）

| 指標 | 定義 | 來源 |
|---|---|---|
| 擷取欄位正確率 | 擷取欄位與標準答案一致的比例 | Evaluation Dataset |
| Schema 通過率 | LLM 輸出一次通過 Schema 驗證的比例 | Evaluation Dataset |
| 人工修正率 | 進入 `needs_review` 後需人工修改欄位的比例 | Evaluation Dataset |
| 重複交易數 | 同一 source ID 建立的正式交易數 > 1 的次數 | Idempotency 測試，目標 0 |
| 平均處理時間 | 接收到 `pending_approval` 的時間 | 尚未量測 |

所有數字以實測為準；未量測者於 Case Study 標示「尚未量測」。

## 5. 範圍

**In scope**：Webhook／表單接收、LLM 擷取、Schema 驗證、業務規則、待審核與核准、RBAC、Idempotency、Retry／Timeout、Audit Log、Evaluation。

**Out of scope**：真實 ERP／CRM 串接、LINE 入口、真實 Email 收信、多租戶、計費、自動寄出報價給客戶。
