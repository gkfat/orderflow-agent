<script setup lang="ts">
import type { BarRow } from '../components/RankedBars.vue';
import type {
    FailureType,
    RequestStatus,
} from '../../shared/domain';

type Dashboard = {
    privacy: 'all' | 'own_customers';
    range: { days: number; since: string };
    summary: { total: number; processed: number; approved: number; rejected: number };
    statuses: { status: RequestStatus; total: number }[];
    daily: { day: string; total: number }[];
    flow: { straightThrough: number; enteredReview: number; corrected: number };
    failures: { failureType: FailureType; requests: number; events: number }[];
    rules: { ruleId: string; level: 'error' | 'warning'; requests: number }[];
    durations: {
        intakeMedianSeconds: number | null;
        intakeSamples: number;
        decisionMedianSeconds: number | null;
        decisionSamples: number;
    };
    quotes: { count: number; amount: number; topCustomers: { customer: string; quotes: number; amount: number }[] };
    llm: { calls: number; failed: number; inputTokens: number; outputTokens: number; avgLatencyMs: number | null };
    backlog: {
        counts: Record<'pending_approval' | 'needs_review' | 'failed', number>;
        oldest: { id: string; status: RequestStatus; customer: string | null; waitingSeconds: number }[];
    };
};

definePageMeta({ roles: ['sales', 'approver'] });
useHead({ title: '總覽 · Orderflow Agent' });

const { can } = useSession();

const PRIVACY_NOTE: Record<Dashboard['privacy'], string> = {
    all: '主管檢視：包含全部客戶與未指派客戶的需求。',
    own_customers: '業務檢視：只計算你負責的客戶，其他業務的客戶不會出現在任何數字中。',
};

const RANGE_OPTIONS = [
    { value: 7, title: '近 7 天' },
    { value: 30, title: '近 30 天' },
    { value: 90, title: '近 90 天' },
];

const days = ref(30);
const { data, error, status: fetchStatus, refresh } = await useFetch<Dashboard>('/api/dashboard', { query: { days } });

const refreshing = computed(() => fetchStatus.value === 'pending' && data.value !== undefined);

const statusRows = computed<BarRow[]>(() => (data.value?.statuses ?? [])
    .filter((row) => row.total > 0)
    .map((row) => ({ key: row.status, label: STATUS_LABEL[row.status], value: row.total })));

const ruleRows = computed<BarRow[]>(() => (data.value?.rules ?? []).map((row) => ({
    key: `${row.ruleId}-${row.level}`,
    label: `${row.ruleId} ${RULE_LABEL[row.ruleId] ?? ''}${row.level === 'warning' ? '（提醒）' : ''}`,
    value: row.requests,
    display: `${formatNumber(row.requests)} 筆`,
})));

const failureRows = computed<BarRow[]>(() => (data.value?.failures ?? []).map((row) => ({
    key: row.failureType,
    label: FAILURE_LABEL[row.failureType],
    value: row.requests,
    display: `${formatNumber(row.requests)} 筆`,
})));

const decided = computed(() => (data.value ? data.value.summary.approved + data.value.summary.rejected : 0));
const averageQuote = computed(() => (data.value && data.value.quotes.count > 0 ? data.value.quotes.amount / data.value.quotes.count : null));
</script>

<template>
    <div>
        <header class="mb-6">
            <h1 class="of-page-title">
                總覽
            </h1>
        </header>

        <v-alert
            v-if="error"
            type="error"
            class="mb-4">
            {{ errorMessage(error) }}
        </v-alert>

        <template v-if="data">
            <v-alert
                variant="tonal"
                density="compact"
                icon="mdi-lock-outline"
                class="mb-6">
                {{ PRIVACY_NOTE[data.privacy] }}
            </v-alert>
            <!-- Current work queue: not affected by the date range -->
            <section class="mb-8">
                <h2 class="section-title">
                    現在要處理
                </h2>
                <v-row>
                    <v-col
                        cols="12"
                        sm="4">
                        <StatTile
                            label="待審核"
                            icon="mdi-clock-outline"
                            :value="formatNumber(data.backlog.counts.pending_approval)"
                            caption="等待主管核准"
                            :to="can('sales', 'approver') ? '/requests?status=pending_approval' : undefined" />
                    </v-col>
                    <v-col
                        cols="12"
                        sm="4">
                        <StatTile
                            label="需人工處理"
                            icon="mdi-account-alert-outline"
                            :value="formatNumber(data.backlog.counts.needs_review)"
                            caption="欄位或規則需修正"
                            :to="can('sales', 'approver') ? '/requests?status=needs_review' : undefined" />
                    </v-col>
                    <v-col
                        cols="12"
                        sm="4">
                        <StatTile
                            label="失敗待重試"
                            icon="mdi-alert-octagon-outline"
                            :value="formatNumber(data.backlog.counts.failed)"
                            caption="外部服務失敗"
                            :to="can('sales', 'approver') ? '/requests?status=failed' : undefined" />
                    </v-col>
                </v-row>
                <v-card
                    v-if="data.backlog.oldest.length > 0"
                    class="mt-4">
                    <v-card-item>
                        <v-card-title class="text-subtitle-1 font-weight-medium">
                            等待最久的項目
                        </v-card-title>
                    </v-card-item>
                    <v-list
                        density="compact"
                        class="pt-0">
                        <v-list-item
                            v-for="item in data.backlog.oldest"
                            :key="item.id"
                            :to="`/requests/${item.id}`">
                            <template #prepend>
                                <StatusChip
                                    :status="item.status"
                                    size="x-small"
                                    class="mr-3" />
                            </template>
                            <v-list-item-title>{{ item.customer ?? '（尚未擷取客戶）' }}</v-list-item-title>
                            <template #append>
                                <span class="text-body-2 text-medium-emphasis">已等待 {{ formatDuration(item.waitingSeconds) }}</span>
                            </template>
                        </v-list-item>
                    </v-list>
                </v-card>
            </section>

            <!-- Filter row scopes everything below it -->
            <div class="d-flex align-center flex-wrap ga-3 mb-4">
                <h2 class="section-title mb-0">
                    成效分析
                </h2>
                <v-btn-toggle
                    v-model="days"
                    mandatory
                    density="comfortable"
                    variant="outlined"
                    color="primary"
                    divided>
                    <v-btn
                        v-for="option in RANGE_OPTIONS"
                        :key="option.value"
                        :value="option.value">
                        {{ option.title }}
                    </v-btn>
                </v-btn-toggle>
                <v-btn
                    icon="mdi-refresh"
                    variant="text"
                    aria-label="重新整理"
                    @click="refresh()" />
                <span class="text-caption text-medium-emphasis">依需求接收日期篩選</span>
            </div>

            <div :class="{ refreshing }">
                <v-row class="mb-2">
                    <v-col
                        cols="12"
                        md="5">
                        <v-card class="h-100">
                            <v-card-text>
                                <div class="text-body-2 text-medium-emphasis">
                                    核准報價總額
                                </div>
                                <div class="hero-figure">
                                    {{ formatMoney(data.quotes.amount) }}
                                </div>
                                <div class="text-body-2 text-medium-emphasis">
                                    {{ formatNumber(data.quotes.count) }} 張報價單
                                    <template v-if="averageQuote !== null">
                                        · 平均每張 {{ formatMoney(averageQuote) }}
                                    </template>
                                </div>
                            </v-card-text>
                        </v-card>
                    </v-col>
                    <v-col
                        cols="12"
                        md="7">
                        <v-row>
                            <v-col cols="6">
                                <StatTile
                                    label="收到需求"
                                    icon="mdi-inbox-arrow-down-outline"
                                    :value="formatNumber(data.summary.total)"
                                    :caption="`已處理 ${formatNumber(data.summary.processed)} 筆`" />
                            </v-col>
                            <v-col cols="6">
                                <StatTile
                                    label="自動通過率"
                                    icon="mdi-robot-outline"
                                    :value="formatPercent(data.flow.straightThrough, data.summary.processed)"
                                    caption="不需人工修正即進入待審核" />
                            </v-col>
                            <v-col cols="6">
                                <StatTile
                                    label="人工介入率"
                                    icon="mdi-account-edit-outline"
                                    :value="formatPercent(data.flow.enteredReview, data.summary.processed)"
                                    :caption="`${formatNumber(data.flow.enteredReview)} 筆曾轉人工處理`" />
                            </v-col>
                            <v-col cols="6">
                                <StatTile
                                    label="核准率"
                                    icon="mdi-check-circle-outline"
                                    :value="formatPercent(data.summary.approved, decided)"
                                    :caption="`已決策 ${formatNumber(decided)} 筆（核准 + 駁回）`" />
                            </v-col>
                        </v-row>
                    </v-col>
                </v-row>

                <v-row>
                    <v-col
                        cols="12"
                        md="7">
                        <ChartCard
                            title="每日收到的需求"
                            subtitle="單位：筆"
                            :empty="data.summary.total === 0">
                            <template #chart>
                                <DailyColumns
                                    :rows="data.daily"
                                    unit="筆" />
                            </template>
                            <template #table>
                                <v-table
                                    density="compact"
                                    height="220"
                                    fixed-header>
                                    <thead>
                                        <tr>
                                            <th>日期</th>
                                            <th class="text-right">
                                                需求數
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr
                                            v-for="row in data.daily"
                                            :key="row.day">
                                            <td>{{ row.day }}</td>
                                            <td class="text-right num">
                                                {{ formatNumber(row.total) }}
                                            </td>
                                        </tr>
                                    </tbody>
                                </v-table>
                            </template>
                        </ChartCard>
                    </v-col>
                    <v-col
                        cols="12"
                        md="5">
                        <ChartCard
                            title="需求目前狀態"
                            subtitle="依處理流程排序"
                            :empty="statusRows.length === 0">
                            <template #chart>
                                <RankedBars :rows="statusRows" />
                            </template>
                            <template #table>
                                <DataTable
                                    :rows="statusRows"
                                    label-header="狀態"
                                    value-header="筆數" />
                            </template>
                        </ChartCard>
                    </v-col>

                    <v-col
                        cols="12"
                        md="6">
                        <ChartCard
                            title="最常觸發的業務規則"
                            subtitle="每筆需求同一規則只計一次；可看出哪些流程最常需要人工"
                            :empty="ruleRows.length === 0">
                            <template #chart>
                                <RankedBars :rows="ruleRows" />
                            </template>
                            <template #table>
                                <DataTable
                                    :rows="ruleRows"
                                    label-header="規則"
                                    value-header="需求數" />
                            </template>
                        </ChartCard>
                    </v-col>
                    <v-col
                        cols="12"
                        md="6">
                        <ChartCard
                            title="失敗與例外類型"
                            subtitle="依受影響的需求數排序"
                            :empty="failureRows.length === 0">
                            <template #chart>
                                <RankedBars :rows="failureRows" />
                            </template>
                            <template #table>
                                <DataTable
                                    :rows="failureRows"
                                    label-header="類型"
                                    value-header="需求數" />
                            </template>
                        </ChartCard>
                    </v-col>
                </v-row>

                <h2 class="section-title mt-8">
                    處理時效與 AI 使用量
                </h2>
                <v-row>
                    <v-col
                        cols="12"
                        sm="6"
                        md="3">
                        <StatTile
                            label="接收 → 可審核（中位數）"
                            icon="mdi-timer-outline"
                            :value="data.durations.intakeMedianSeconds === null ? '尚無資料' : formatDuration(data.durations.intakeMedianSeconds)"
                            :caption="`樣本 ${data.durations.intakeSamples} 筆，含人工修正時間`" />
                    </v-col>
                    <v-col
                        cols="12"
                        sm="6"
                        md="3">
                        <StatTile
                            label="待審核 → 決策（中位數）"
                            icon="mdi-gavel"
                            :value="data.durations.decisionMedianSeconds === null ? '尚無資料' : formatDuration(data.durations.decisionMedianSeconds)"
                            :caption="`樣本 ${data.durations.decisionSamples} 筆`" />
                    </v-col>
                    <v-col
                        cols="12"
                        sm="6"
                        md="3">
                        <StatTile
                            label="AI 擷取次數"
                            icon="mdi-creation-outline"
                            :value="formatNumber(data.llm.calls)"
                            :caption="`失敗 ${formatNumber(data.llm.failed)} 次 · 平均 ${data.llm.avgLatencyMs === null ? '—' : formatDuration(data.llm.avgLatencyMs / 1000)}`" />
                    </v-col>
                    <v-col
                        cols="12"
                        sm="6"
                        md="3">
                        <StatTile
                            label="AI Token 用量"
                            icon="mdi-counter"
                            :value="formatCompact(data.llm.inputTokens + data.llm.outputTokens)"
                            :caption="`輸入 ${formatCompact(data.llm.inputTokens)} · 輸出 ${formatCompact(data.llm.outputTokens)}`" />
                    </v-col>
                </v-row>

                <v-card
                    v-if="data.quotes.topCustomers.length > 0"
                    class="mt-6">
                    <v-card-item>
                        <v-card-title class="text-subtitle-1 font-weight-medium">
                            報價金額前 5 名客戶
                        </v-card-title>
                    </v-card-item>
                    <v-table density="comfortable">
                        <thead>
                            <tr>
                                <th>客戶</th>
                                <th class="text-right">
                                    報價單
                                </th>
                                <th class="text-right">
                                    金額
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="row in data.quotes.topCustomers"
                                :key="row.customer">
                                <td>{{ row.customer }}</td>
                                <td class="text-right num">
                                    {{ formatNumber(row.quotes) }}
                                </td>
                                <td class="text-right num">
                                    {{ formatMoney(row.amount) }}
                                </td>
                            </tr>
                        </tbody>
                    </v-table>
                </v-card>
            </div>
        </template>
    </div>
</template>

<style scoped>
.section-title {
    font-size: 1rem;
    font-weight: 600;
    margin-bottom: 12px;
}

.hero-figure {
    font-family: var(--of-font-display);
    font-stretch: 112%;
    font-size: 3rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    margin: 4px 0;
    word-break: break-word;
}

.num {
    font-variant-numeric: tabular-nums;
}

/* Refetch keeps the previous render at reduced opacity */
.refreshing {
    opacity: 0.55;
    transition: opacity 0.15s;
}
</style>
