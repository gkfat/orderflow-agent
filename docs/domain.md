# Domain：資料 Schema、業務規則與狀態機

## 1. 擷取 Schema（LLM Structured Output）

LLM 只輸出以下結構；以 Zod 於執行期驗證，不通過即 `needs_review`（Schema Failure）。

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `customer.companyName` | string (1–200) | ✓ | 客戶公司名稱 |
| `customer.contactName` | string (≤100) \| null | | 聯絡人 |
| `customer.email` | email \| null | | 聯絡 Email |
| `items` | array (1–50) | ✓ | 品項清單 |
| `items[].sku` | string \| null | | 產品編號；原文未提供則為 null |
| `items[].description` | string (1–300) | ✓ | 原文品項描述 |
| `items[].quantity` | positive integer | ✓ | 數量 |
| `items[].requestedUnitPrice` | non-negative number \| null | | 客戶指定單價 |
| `requestedDeliveryDate` | ISO date (YYYY-MM-DD) \| null | | 需求交期 |
| `currency` | `"TWD"` \| `"USD"` \| null | | 幣別；null 視為 TWD |
| `notes` | string (≤1000) \| null | | 其他備註 |

原則：原文沒有的資訊輸出 `null`，**不得推測**。

## 2. 業務規則（程式化，非 LLM 判斷）

| ID | 規則 | 違反時 | 等級 |
|---|---|---|---|
| BR-01 | `sku` 必須存在於產品主檔且為上架狀態 | Business Logic Failure | error |
| BR-02 | `sku` 為 null 時無法自動比對 | 需人工指定品項 | error |
| BR-03 | `quantity` ≥ 產品最低訂購量（MOQ） | Business Logic Failure | error |
| BR-04 | `quantity` ≤ 單筆上限（產品主檔 `maxOrderQty`） | Business Logic Failure | error |
| BR-05 | `requestedUnitPrice` ≥ 價格底線（`listPrice × (1 − maxDiscountRate)`） | Business Logic Failure | error |
| BR-06 | `requestedDeliveryDate` ≥ 今日 + 產品 `leadTimeDays` | 標示急單 | warning |
| BR-07 | 客戶 Email 不在客戶主檔 | 標示新客戶 | warning |
| BR-08 | `currency` 為 null 或 TWD（價目表僅 TWD） | 需人工換算幣別 | error |

- 任一 `error` → `needs_review`；僅 `warning` → 進入 `pending_approval` 並在審核畫面顯示。
- 報價單一律以 TWD 開立；BR-08 違規時不再檢查其他規則，避免以不同幣別比較價格。
- 規則參數存在產品主檔（`moq`、`maxOrderQty`、`listPrice`、`maxDiscountRate`、`leadTimeDays`），不寫死在程式中。

## 3. 狀態機

```mermaid
stateDiagram-v2
  [*] --> received
  received --> extracted: LLM 擷取成功
  received --> needs_review: Schema Failure
  received --> failed: Infrastructure Failure（retry 用盡）
  extracted --> validated: 規則無 error
  extracted --> needs_review: 規則有 error
  validated --> pending_approval: 建立待審核項目
  needs_review --> validated: operator 修正後規則通過
  needs_review --> rejected: 駁回
  pending_approval --> approved: approver 核准（建立正式報價單）
  pending_approval --> rejected: approver 駁回
  failed --> received: 手動重試
  approved --> [*]
  rejected --> [*]
```

- 每次狀態更新 MUST 帶前置狀態條件（`UPDATE ... WHERE id = ? AND status = ?`），影響 0 列即視為衝突，不覆蓋。
- `approved`、`rejected` 為終態，不可再轉換。

## 4. 角色、權限與客戶歸屬

| 動作 | sales（業務） | approver（主管） |
|---|:-:|:-:|
| 儀表板 | 僅自己客戶 | 全部 |
| 查看需求、歷程、報價單 | 僅自己客戶 | ✓ |
| 提交需求（Demo 表單） | ✓ | ✓ |
| 業務規則設定（啟用／等級） | | ✓ |
| 修正 `needs_review`、重試 `failed` | 僅自己客戶 | ✓ |
| 核准／駁回 | | ✓ |
| 客戶聯絡資料 | 僅自己客戶 | ✓ |
| 新增客戶、指派負責業務 | | ✓ |

- 每位客戶一位負責業務（`customers.owner_id`），由主管指派；`customers.email` UNIQUE，同一寄件者不會被重複建檔。
- 需求依擷取出的 Email 對應客戶（`requests.customer_id`）；寄件者不在主檔或客戶未指派時，只有主管看得到。
- 讀取範圍外的需求回 404（不透露存在）；寫入越權回 403 並記錄 Authorization Failure。
- 指派以前置負責人做 compare-and-set，兩位主管同時指派時只有一位成功。

## 5. Idempotency

- `source_id`：Webhook 來源提供的訊息 ID；表單提交時由前端產生 UUID。
- `requests.source_id` UNIQUE：重送不會建立第二筆需求，回傳既有紀錄。
- `quotes.request_id` UNIQUE：重複核准不會建立第二張正式報價單，回傳既有報價單。

## 6. Failure 分類（寫入 Audit Log）

`schema_failure`、`business_logic_failure`、`authorization_failure`、`infrastructure_failure`
