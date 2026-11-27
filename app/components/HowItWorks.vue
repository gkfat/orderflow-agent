<script setup lang="ts">
/** "How it works" block of the landing page: the route a mail takes, who may do what, and the rules. */
const ROUTE = [
    { stage: '收件', actor: '系統', body: '信件或 Webhook 進來即建檔。以訊息 ID 去重，同一封信不會被處理兩次。' },
    { stage: 'AI 擷取', actor: 'LLM', body: '把信件內容轉成客戶、料號、數量、交期等固定欄位；原文沒寫的一律留空，不推測。' },
    { stage: '規則檢核', actor: '程式', body: '檢查料號、數量、價格底線、交期與幣別。有問題就退回，由負責業務修正。' },
    { stage: '主管核准', actor: '主管', body: '確認後蓋章，系統建立正式報價單。重複按核准也只會有一張。' },
];

type Access = 'yes' | 'own' | 'no';

const ROLES = ['業務', '主管'] as const;

const MATRIX: { action: string; access: [Access, Access] }[] = [
    { action: '儀表板', access: ['own', 'yes'] },
    { action: '查看需求與報價單', access: ['own', 'yes'] },
    { action: '修正退回的需求、重試失敗', access: ['own', 'yes'] },
    { action: '核准／駁回', access: ['no', 'yes'] },
    { action: '維護客戶聯絡資料', access: ['own', 'yes'] },
    { action: '新增客戶、指派負責業務', access: ['no', 'yes'] },
    { action: '業務規則設定', access: ['no', 'yes'] },
    { action: '試送一封詢價信', access: ['yes', 'yes'] },
];

const ACCESS_TEXT: Record<Access, string> = {
    yes: '可',
    own: '僅自己客戶',
    no: '—',
};

const RULES = [
    { id: 'BR-01', blocking: true, text: '料號必須存在且仍在販售' },
    { id: 'BR-02', blocking: true, text: '必須有料號；只有描述時需人工指定' },
    { id: 'BR-03', blocking: true, text: '數量不得低於最低訂購量' },
    { id: 'BR-04', blocking: true, text: '數量不得超過單筆上限' },
    { id: 'BR-05', blocking: true, text: '指定單價不得低於底線（牌價 × (1 − 最大折扣)）' },
    { id: 'BR-06', blocking: false, text: '交期短於備貨天數時標示急單' },
    { id: 'BR-07', blocking: false, text: '寄件者不在客戶主檔時標示新客戶' },
    { id: 'BR-08', blocking: true, text: '價目表僅有 TWD，其他幣別需人工換算' },
];
</script>

<template>
    <div class="how">
        <ol class="route">
            <li
                v-for="(step, index) in ROUTE"
                :key="step.stage"
                class="route-step">
                <div class="route-top">
                    <span class="route-no of-mono">{{ String(index + 1).padStart(2, '0') }}</span>
                    <span class="route-actor of-label">{{ step.actor }}</span>
                </div>
                <h3 class="route-stage">
                    {{ step.stage }}
                </h3>
                <p class="route-body">
                    {{ step.body }}
                </p>
            </li>
        </ol>

        <div class="tables">
            <div>
                <h3 class="table-title of-label">
                    誰能做什麼
                </h3>
                <div class="table-scroll">
                    <table class="matrix">
                        <thead>
                            <tr>
                                <th scope="col">
                                    <span class="sr-only">動作</span>
                                </th>
                                <th
                                    v-for="role in ROLES"
                                    :key="role"
                                    scope="col">
                                    {{ role }}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="row in MATRIX"
                                :key="row.action">
                                <th scope="row">
                                    {{ row.action }}
                                </th>
                                <td
                                    v-for="(access, index) in row.access"
                                    :key="index"
                                    :class="`is-${access}`">
                                    {{ ACCESS_TEXT[access] }}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p class="table-note">
                    權限由伺服器檢查；查不到別人客戶的單，越權操作會被拒絕並記錄。
                </p>
            </div>
            <div>
                <h3 class="table-title of-label">
                    業務規則
                </h3>
                <table class="rules">
                    <tbody>
                        <tr
                            v-for="rule in RULES"
                            :key="rule.id">
                            <td class="of-mono rule-id">
                                {{ rule.id }}
                            </td>
                            <td>{{ rule.text }}</td>
                            <td class="rule-kind">
                                <v-icon
                                    :icon="rule.blocking ? 'mdi-arrow-u-left-top' : 'mdi-alert-outline'"
                                    size="16" />
                                {{ rule.blocking ? '退回' : '提醒' }}
                            </td>
                        </tr>
                    </tbody>
                </table>
                <p class="table-note">
                    「退回」交給負責業務修正；「提醒」仍會送主管核准，並標示給主管看。
                </p>
            </div>
        </div>
    </div>
</template>

<style scoped>
.route {
    list-style: none;
    margin: 0 0 64px;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    border-top: 2px solid var(--of-ink);
}

.route-step {
    padding: 18px 20px 0 0;
}

.route-step + .route-step {
    padding-left: 20px;
    border-left: 1px solid var(--of-rule);
}

.route-top {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 10px;
}

.route-no {
    font-size: 0.8rem;
    color: var(--of-ink-faint);
}

.route-stage {
    font-size: 1.25rem;
    font-weight: 700;
    margin-bottom: 8px;
}

.route-body {
    color: var(--of-ink-soft);
    line-height: 1.75;
    font-size: 0.95rem;
}

.tables {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 48px;
}

.table-title {
    padding-bottom: 10px;
    border-bottom: 2px solid var(--of-ink);
}

.table-scroll {
    overflow-x: auto;
}

table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.92rem;
}

.matrix th,
.matrix td,
.rules td {
    padding: 11px 8px;
    border-bottom: 1px solid var(--of-rule);
    text-align: left;
}

.matrix thead th {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--of-ink-soft);
}

.matrix tbody th {
    font-weight: 500;
}

.matrix td {
    white-space: nowrap;
    color: var(--of-ink);
}

.matrix td.is-no {
    color: var(--of-ink-faint);
}

.matrix td.is-own {
    color: var(--of-chart);
    font-weight: 600;
}

.rule-id {
    width: 5.5em;
    color: var(--of-ink-soft);
}

.rule-kind {
    white-space: nowrap;
    text-align: right !important;
    color: var(--of-ink-soft);
}

.table-note {
    margin-top: 12px;
    font-size: 0.82rem;
    color: var(--of-ink-faint);
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
}

@media (max-width: 960px) {
    .route {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        row-gap: 24px;
    }

    .route-step:nth-child(3) {
        padding-left: 0;
        border-left: 0;
    }

    .tables {
        grid-template-columns: 1fr;
    }
}

@media (max-width: 520px) {
    .route {
        grid-template-columns: 1fr;
    }

    .route-step + .route-step {
        padding-left: 0;
        border-left: 0;
        border-top: 1px solid var(--of-rule);
    }
}
</style>
