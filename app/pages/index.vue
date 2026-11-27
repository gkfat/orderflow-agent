<script setup lang="ts">
import type { SlipStage } from '../components/ApprovalSlip.vue';

definePageMeta({ layout: 'landing', public: true });
useHead({ title: 'Orderflow · 客戶來信，自動成單' });

// Staged demo on the quote sheet: stage seals press in order, approval last
const DEMO_SLIP: SlipStage[] = [
    { key: 'in', label: '收件', state: 'done', seal: { text: '收', tone: 'ink' }, animate: true, delay: 1700 },
    { key: 'ai', label: 'AI 擷取', state: 'done', seal: { text: '擷', tone: 'ink' }, animate: true, delay: 2000 },
    { key: 'rule', label: '規則檢核', state: 'done', seal: { text: '檢', tone: 'ink' }, animate: true, delay: 2300 },
    { key: 'boss', label: '主管核准', state: 'done', seal: { text: '核准', tone: 'seal' }, animate: true, delay: 2900 },
];

const SPEC_GROUPS = [
    {
        title: '權限與隱私',
        rows: [
            { term: '角色權限分界', detail: '業務與主管兩種角色。核准、駁回、指派客戶與規則設定只有主管能做；每次越權嘗試都被伺服器拒絕並寫入紀錄。' },
            { term: '訂單隱私', detail: '業務只看得到自己客戶的需求與報價單，別人客戶的單連「是否存在」都查不到。' },
            { term: '客戶歸屬不互搶', detail: '每位客戶只有一位負責業務，由主管指派。同一個 Email 不會被重複建檔；兩位主管同時指派時只有一位會成功。' },
            { term: '業務的客戶管理', detail: '業務在「我的客戶」維護聯絡人、電話與備註，並看到每位客戶進行中的需求與累計報價。' },
        ],
    },
    {
        title: '可靠性',
        rows: [
            { term: 'AI 只讀信', detail: 'LLM 只把信件轉成固定欄位；產品、數量、價格、交期、幣別由程式規則判斷，不讓模型決定能不能成單。' },
            { term: '不會重複成單', detail: '同一封信重送、兩人同時按核准，都只會產生一張報價單，由資料庫唯一性約束保證。' },
            { term: '完整處理歷程', detail: '每次狀態變更、人工修正、核准與越權嘗試都有紀錄，可追查誰在何時做了什麼。' },
            { term: '營運儀表板', detail: '待辦、自動通過率、人工介入率、最常觸發的規則與處理時效，依身分只顯示可看的範圍。' },
        ],
    },
];
</script>

<template>
    <div>
        <section class="hero">
            <div class="hero-copy">
                <h1 class="hero-title of-display">
                    客戶來信，<br>自動成單。
                </h1>
                <p class="hero-lead">
                    串接業務信箱。LLM 讀懂詢價信、程式檢查業務規則，整理成一張張待核准的報價單；
                    主管確認後蓋章，正式成單。業務不必再手動抄寫。
                </p>
                <div class="hero-actions">
                    <v-btn
                        to="/login"
                        color="primary"
                        size="x-large"
                        variant="flat"
                        append-icon="mdi-arrow-right">
                        選擇身分進入 Demo
                    </v-btn>
                    <v-btn
                        href="#how-it-works"
                        size="x-large"
                        variant="text">
                        看它怎麼運作
                    </v-btn>
                </div>
            </div>

            <div
                class="desk"
                role="img"
                aria-label="示意：一封詢價信的欄位被擷取成報價單，經四個關卡蓋章後核准">
                <article
                    class="sheet mail"
                    aria-hidden="true">
                    <div class="mail-row">
                        <span class="of-label">寄件者</span>
                        <span>王志明 &lt;purchasing@hongda…&gt;</span>
                    </div>
                    <div class="mail-row">
                        <span class="of-label">主旨</span>
                        <span class="font-weight-medium">詢價 - 螺栓與軸承</span>
                    </div>
                    <p class="mail-body">
                        您好，<mark style="--d: 0">宏達精機</mark>想詢價以下品項：
                        <mark style="--d: 1"><span class="of-mono">BLT-M8-30</span> 螺栓 2000 支</mark>、
                        <mark style="--d: 2"><span class="of-mono">BRG-6204</span> 軸承 50 顆</mark>，
                        希望 <mark style="--d: 3">12/20 前到貨</mark>，幣別台幣。謝謝！
                    </p>
                </article>

                <article
                    class="sheet quote"
                    aria-hidden="true">
                    <header class="quote-head">
                        <div>
                            <div class="quote-title">
                                報價單
                            </div>
                            <div class="of-label">
                                QUOTATION
                            </div>
                        </div>
                        <div class="of-mono quote-no">
                            Q-20261127-3F77
                        </div>
                    </header>
                    <dl class="quote-fields">
                        <div
                            class="fill"
                            style="--d: 0">
                            <dt class="of-label">
                                客戶
                            </dt>
                            <dd>宏達精機股份有限公司</dd>
                        </div>
                        <div
                            class="fill"
                            style="--d: 3">
                            <dt class="of-label">
                                交期
                            </dt>
                            <dd class="of-mono">
                                2026-12-20
                            </dd>
                        </div>
                    </dl>
                    <table class="quote-lines">
                        <thead>
                            <tr>
                                <th>料號</th>
                                <th>數量</th>
                                <th>單價</th>
                                <th>金額</th>
                            </tr>
                        </thead>
                        <tbody class="of-mono">
                            <tr
                                class="fill"
                                style="--d: 1">
                                <td>BLT-M8-30</td>
                                <td>2,000</td>
                                <td>2.50</td>
                                <td>5,000</td>
                            </tr>
                            <tr
                                class="fill"
                                style="--d: 2">
                                <td>BRG-6204</td>
                                <td>50</td>
                                <td>68.00</td>
                                <td>3,400</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr
                                class="fill"
                                style="--d: 4">
                                <td colspan="3">
                                    合計
                                </td>
                                <td class="of-mono">
                                    NT$8,400
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                    <ApprovalSlip
                        :stages="DEMO_SLIP"
                        compact />
                </article>
            </div>
        </section>

        <section
            id="how-it-works"
            class="block">
            <div class="block-head">
                <h2 class="block-title of-display">
                    運作方式
                </h2>
                <p class="block-lead">
                    AI 只負責讀懂信件。能不能成單，由程式規則與人來決定，每一步都留下紀錄。
                </p>
            </div>
            <HowItWorks />
        </section>

        <section class="block">
            <div class="block-head">
                <h2 class="block-title of-display">
                    規格
                </h2>
                <p class="block-lead">
                    為多位業務共用的企業流程而設計。下列每一項都能登入後實際操作驗證。
                </p>
            </div>
            <div class="spec">
                <div
                    v-for="group in SPEC_GROUPS"
                    :key="group.title"
                    class="spec-group">
                    <h3 class="spec-group-title of-label">
                        {{ group.title }}
                    </h3>
                    <dl>
                        <div
                            v-for="row in group.rows"
                            :key="row.term"
                            class="spec-row">
                            <dt>{{ row.term }}</dt>
                            <dd>{{ row.detail }}</dd>
                        </div>
                    </dl>
                </div>
            </div>
        </section>

        <section class="closing">
            <div class="closing-inner">
                <h2 class="closing-title of-display">
                    換個身分，看到的就不一樣。
                </h2>
                <p class="closing-lead">
                    用業務登入，只會看到自己的客戶；切換成主管，就能蓋章核准、指派客戶。身分可隨時在左側選單切換。
                </p>
                <v-btn
                    to="/login"
                    size="x-large"
                    color="white"
                    variant="flat"
                    append-icon="mdi-arrow-right">
                    選擇身分進入 Demo
                </v-btn>
            </div>
        </section>
    </div>
</template>

<style scoped>
/* ---------- hero ---------- */
.hero {
    max-width: 1280px;
    margin: 0 auto;
    padding: clamp(40px, 7vw, 96px) clamp(16px, 4vw, 56px) clamp(56px, 8vw, 112px);
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    gap: clamp(32px, 5vw, 72px);
    align-items: center;
}

.hero-title {
    font-size: clamp(2.6rem, 6vw, 4.6rem);
    margin-bottom: 24px;
}

.hero-lead {
    font-size: 1.1rem;
    line-height: 1.9;
    color: var(--of-ink-soft);
    max-width: 34em;
    margin-bottom: 32px;
}

.hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}

/* ---------- the desk: mail sheet under a quote sheet ---------- */
.desk {
    position: relative;
    min-height: 580px;
}

.sheet {
    background: var(--of-sheet);
    border: 1px solid var(--of-rule);
    border-radius: 3px;
    box-shadow: 0 1px 0 rgba(27, 42, 74, 0.04), 0 18px 40px -24px rgba(27, 42, 74, 0.35);
}

.mail {
    position: absolute;
    top: 0;
    left: 0;
    width: 70%;
    padding: 18px 20px;
    transform: rotate(-2.2deg);
    font-size: 0.9rem;
}

.mail-row {
    display: flex;
    gap: 12px;
    align-items: baseline;
    padding: 4px 0;
    border-bottom: 1px dashed var(--of-rule-faint);
}

.mail-row .of-label {
    width: 3.5em;
    flex-shrink: 0;
}

.mail-body {
    margin-top: 12px;
    line-height: 2;
}

/* Extracted phrases get marked one after another */
mark {
    background: linear-gradient(transparent 55%, rgba(47, 93, 158, 0.22) 55%);
    background-size: 0% 100%;
    background-repeat: no-repeat;
    color: inherit;
    animation: mark-in 420ms ease-out forwards;
    animation-delay: calc(300ms + var(--d) * 260ms);
}

@keyframes mark-in {
    to {
        background-size: 100% 100%;
    }
}

.quote {
    position: absolute;
    right: 0;
    top: 176px;
    width: 76%;
    padding: 20px 22px 22px;
    transform: rotate(1.2deg);
}

.quote-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding-bottom: 10px;
    border-bottom: 2px solid var(--of-ink);
    margin-bottom: 12px;
}

.quote-title {
    font-family: var(--of-font-display);
    font-stretch: 112%;
    font-weight: 700;
    font-size: 1.3rem;
    letter-spacing: 0.2em;
}

.quote-no {
    font-size: 0.78rem;
    color: var(--of-ink-soft);
    padding-top: 4px;
}

.quote-fields {
    display: grid;
    grid-template-columns: 1.6fr 1fr;
    gap: 8px 16px;
    margin-bottom: 12px;
}

.quote-fields dd {
    margin: 2px 0 0;
    font-weight: 500;
    border-bottom: 1px solid var(--of-rule);
    padding-bottom: 4px;
}

.quote-lines {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.82rem;
    margin-bottom: 14px;
}

.quote-lines th {
    text-align: right;
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    color: var(--of-ink-faint);
    border-bottom: 1px solid var(--of-rule);
    padding: 4px 0;
}

.quote-lines td {
    text-align: right;
    padding: 6px 0;
    border-bottom: 1px solid var(--of-rule-faint);
}

.quote-lines th:first-child,
.quote-lines td:first-child {
    text-align: left;
}

.quote-lines tfoot td {
    border-bottom: 0;
    font-weight: 600;
    padding-top: 8px;
}

/* Filled fields appear in the same order the phrases were marked */
.fill {
    opacity: 0;
    animation: fill-in 360ms ease-out forwards;
    animation-delay: calc(500ms + var(--d) * 260ms);
}

@keyframes fill-in {
    from {
        opacity: 0;
        transform: translateY(3px);
    }

    to {
        opacity: 1;
        transform: none;
    }
}

/* ---------- content blocks ---------- */
.block {
    max-width: 1280px;
    margin: 0 auto;
    padding: clamp(56px, 7vw, 96px) clamp(16px, 4vw, 56px);
    border-top: 1px solid var(--of-rule);
    scroll-margin-top: 64px;
}

.block-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 16px 48px;
    align-items: end;
    margin-bottom: 40px;
}

.block-title {
    font-size: clamp(1.9rem, 3.6vw, 2.8rem);
}

.block-lead {
    color: var(--of-ink-soft);
    line-height: 1.8;
    max-width: 38em;
}

/* Spec sheet: term / definition rows, grouped */
.spec {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 48px;
}

.spec-group-title {
    padding-bottom: 10px;
    border-bottom: 2px solid var(--of-ink);
}

.spec-row {
    display: grid;
    grid-template-columns: 9em minmax(0, 1fr);
    gap: 16px;
    padding: 16px 0;
    border-bottom: 1px solid var(--of-rule);
}

.spec-row dt {
    font-weight: 700;
}

.spec-row dd {
    margin: 0;
    color: var(--of-ink-soft);
    line-height: 1.75;
}

/* ---------- closing ---------- */
.closing {
    background: var(--of-ink);
    color: #fff;
}

.closing-inner {
    max-width: 1280px;
    margin: 0 auto;
    padding: clamp(56px, 7vw, 96px) clamp(16px, 4vw, 56px);
}

.closing-title {
    font-size: clamp(1.9rem, 4vw, 3rem);
    margin-bottom: 16px;
}

.closing-lead {
    color: rgba(255, 255, 255, 0.72);
    line-height: 1.8;
    max-width: 40em;
    margin-bottom: 32px;
}

/* ---------- responsive ---------- */
@media (max-width: 960px) {
    .hero,
    .block-head,
    .spec {
        grid-template-columns: 1fr;
    }

    .desk {
        min-height: 0;
        display: grid;
        gap: 16px;
    }

    .mail,
    .quote {
        position: static;
        width: auto;
        transform: none;
    }
}

@media (max-width: 520px) {
    .spec-row {
        grid-template-columns: 1fr;
        gap: 4px;
    }
}
</style>
