<script setup lang="ts">
import type { SlipStage } from '../../components/ApprovalSlip.vue';
import type { CorrectionProduct } from '../../components/CorrectionForm.vue';
import type {
    Extraction,
    FailureType,
    RequestStatus,
    RuleViolation,
} from '../../../shared/domain';

type Detail = {
    request: {
        id: string;
        sourceId: string;
        channel: string;
        rawText: string;
        status: RequestStatus;
        extraction: Extraction | null;
        violations: RuleViolation[] | null;
        failureType: FailureType | null;
        failureReason: string | null;
        attempts: number;
        createdAt: string;
    };
    history: {
        id: number;
        action: string;
        actorType: string;
        actorName: string | null;
        actorRole: string | null;
        fromStatus: RequestStatus | null;
        toStatus: RequestStatus | null;
        failureType: FailureType | null;
        detail: Record<string, unknown> | null;
        createdAt: string;
    }[];
    quote: {
        quoteNo: string;
        currency: string;
        totalAmount: number;
        lines: { sku: string; name: string; quantity: number; unitPrice: number; amount: number }[];
        createdAt: string;
    } | null;
    customer: { id: string; companyName: string; ownerName: string | null } | null;
};

definePageMeta({ roles: ['sales', 'approver'] });

const route = useRoute();
const id = computed(() => String(route.params.id));
const { can } = useSession();

const { data, refresh, error } = await useFetch<Detail>(() => `/api/requests/${id.value}`);
const { data: allProducts } = await useFetch<CorrectionProduct[]>('/api/products', { default: () => [] });

const busy = ref(false);
const createCustomerOpen = ref(false);
const actionError = ref<string | null>(null);
const rejectReason = ref('');
const rejectOpen = ref(false);

const request = computed(() => data.value?.request ?? null);
const status = computed(() => request.value?.status ?? null);

async function act(path: string, body?: Record<string, unknown>): Promise<void> {
    busy.value = true;
    actionError.value = null;

    try {
        await $fetch(`/api/requests/${id.value}/${path}`, { method: 'POST', body });
        // Press the approval seal once, right after this user approved
        justApproved.value = path === 'approve';
    } catch (cause) {
        console.error(`[request] ${path} failed:`, cause);
        actionError.value = errorMessage(cause);
    } finally {
        busy.value = false;
        // Always reload: the server state is the source of truth after any attempt
        await refresh();
    }
}

function money(value: number, currency: string): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
}

const justApproved = ref(false);

function stampDate(value: string | undefined): string | undefined {
    if (!value) return undefined;

    const date = new Date(value);

    return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

/** 簽核欄 stages derived from the status and the audit history (first time each step happened). */
const slipStages = computed<SlipStage[]>(() => {
    const current = status.value;

    if (!current) return [];

    const at = (action: string) => data.value?.history.find((entry) => entry.action === action)?.createdAt;
    const extracted = at('llm_extracted');
    const queued = at('approval_item_created');
    const decided = at('approved') ?? at('rejected');
    const pastRules = queued !== undefined && current !== 'needs_review';

    return [
        { key: 'in', label: '收件', state: 'done', seal: { text: '收', tone: 'ink', sub: stampDate(request.value?.createdAt) } },
        current === 'failed'
            ? { key: 'ai', label: 'AI 擷取', state: 'blocked', note: '外部服務失敗' }
            : (extracted
                ? { key: 'ai', label: 'AI 擷取', state: 'done', seal: { text: '擷', tone: 'ink', sub: stampDate(extracted) } }
                : { key: 'ai', label: 'AI 擷取', state: 'current' }),
        current === 'needs_review'
            ? { key: 'rule', label: '規則檢核', state: 'blocked', seal: { text: '退', tone: 'alert' }, note: '需人工處理' }
            : (pastRules
                ? { key: 'rule', label: '規則檢核', state: 'done', seal: { text: '檢', tone: 'ink', sub: stampDate(queued) } }
                : { key: 'rule', label: '規則檢核', state: extracted ? 'current' : 'todo' }),
        current === 'approved'
            ? { key: 'boss', label: '主管核准', state: 'done', seal: { text: '核准', tone: 'seal', sub: stampDate(decided) }, animate: justApproved.value }
            : (current === 'rejected'
                ? { key: 'boss', label: '主管核准', state: 'done', seal: { text: '駁回', tone: 'void', sub: stampDate(decided) } }
                : { key: 'boss', label: '主管核准', state: current === 'pending_approval' ? 'current' : 'todo' }),
    ];
});

const guidance = computed(() => (status.value ? STATUS_GUIDANCE[status.value] : null));

// What this identity can do right now; the server checks again (role + customer ownership)
const canEdit = computed(() => status.value === 'needs_review' && can('sales', 'approver'));
const canApprove = computed(() => status.value === 'pending_approval' && can('approver'));
const canReject = computed(() => (status.value === 'pending_approval' || status.value === 'needs_review') && can('approver'));
const canRetry = computed(() => status.value === 'failed' && can('sales', 'approver'));
const hasActions = computed(() => canApprove.value || canReject.value || canRetry.value);

async function confirmReject(): Promise<void> {
    await act('reject', { reason: rejectReason.value });

    if (!actionError.value) {
        rejectOpen.value = false;
        rejectReason.value = '';
    }
}
</script>

<template>
    <div>
        <v-btn
            to="/requests"
            variant="text"
            prepend-icon="mdi-arrow-left"
            class="mb-2">
            返回需求列表
        </v-btn>
        <v-alert
            v-if="error"
            type="error">
            {{ errorMessage(error) }}
        </v-alert>
        <template v-if="request && status">
            <div class="d-flex align-center flex-wrap ga-2 mb-4">
                <h1 class="of-page-title">
                    {{ request.extraction?.customer.companyName ?? '需求' }}
                </h1>
                <StatusChip
                    :status="status"
                    size="default" />
                <v-chip
                    v-if="request.failureType"
                    prepend-icon="mdi-alert-circle-outline"
                    variant="outlined"
                    size="small"
                    label>
                    {{ FAILURE_LABEL[request.failureType] }}
                </v-chip>
                <v-spacer />
                <span class="text-caption of-muted">收到於 {{ formatDateTime(request.createdAt) }} · 來源 <span class="of-mono">{{ request.sourceId }}</span></span>
            </div>

            <v-card class="mb-4">
                <v-card-text>
                    <ApprovalSlip
                        :stages="slipStages"
                        caption="簽核欄" />
                    <div
                        v-if="guidance"
                        class="next-step">
                        <v-icon
                            :icon="STATUS_ICON[status]"
                            :color="STATUS_COLOR[status]"
                            class="next-icon" />
                        <div class="next-text">
                            <div class="font-weight-bold">
                                {{ guidance.title }}
                            </div>
                            <div class="text-body-2 of-muted">
                                {{ guidance.body }}
                                <template v-if="guidance.actor && !hasActions && !canEdit">
                                    由{{ guidance.actor }}處理。
                                </template>
                            </div>
                        </div>
                        <div
                            v-if="hasActions"
                            class="next-actions">
                            <v-btn
                                v-if="canReject"
                                variant="outlined"
                                :disabled="busy"
                                @click="rejectOpen = true">
                                駁回
                            </v-btn>
                            <v-btn
                                v-if="canRetry"
                                color="primary"
                                variant="flat"
                                prepend-icon="mdi-refresh"
                                :loading="busy"
                                @click="act('retry')">
                                重新擷取
                            </v-btn>
                            <v-btn
                                v-if="canApprove"
                                color="seal"
                                variant="flat"
                                prepend-icon="mdi-stamper"
                                :loading="busy"
                                @click="act('approve')">
                                核准並建立報價單
                            </v-btn>
                        </div>
                    </div>
                    <v-alert
                        v-if="actionError"
                        type="error"
                        density="compact"
                        class="mt-3"
                        closable
                        @click:close="actionError = null">
                        {{ actionError }}
                    </v-alert>
                </v-card-text>
            </v-card>

            <v-row>
                <v-col
                    cols="12"
                    md="7">
                    <v-card
                        v-if="canEdit"
                        class="mb-4">
                        <v-card-item>
                            <v-card-title>修正需求</v-card-title>
                        </v-card-item>
                        <v-card-text>
                            <CorrectionForm
                                :initial="request.extraction"
                                :products="allProducts"
                                :violations="request.violations ?? []"
                                :saving="busy"
                                @submit="(extraction) => act('correct', { extraction })" />
                        </v-card-text>
                    </v-card>

                    <v-card
                        v-else
                        class="mb-4">
                        <v-card-item>
                            <v-card-title>擷取結果</v-card-title>
                        </v-card-item>
                        <v-card-text v-if="request.extraction">
                            <dl class="facts">
                                <div>
                                    <dt class="of-label">
                                        客戶
                                    </dt>
                                    <dd>{{ request.extraction.customer.companyName }}</dd>
                                </div>
                                <div>
                                    <dt class="of-label">
                                        交期
                                    </dt>
                                    <dd class="of-mono">
                                        {{ request.extraction.requestedDeliveryDate ?? '未指定' }}
                                    </dd>
                                </div>
                                <div>
                                    <dt class="of-label">
                                        幣別
                                    </dt>
                                    <dd>{{ request.extraction.currency ?? 'TWD（未指定）' }}</dd>
                                </div>
                            </dl>
                            <v-table density="compact">
                                <thead>
                                    <tr>
                                        <th>料號</th>
                                        <th>原文描述</th>
                                        <th class="text-right">
                                            數量
                                        </th>
                                        <th class="text-right">
                                            指定單價
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr
                                        v-for="(item, index) in request.extraction.items"
                                        :key="index">
                                        <td class="of-mono">
                                            {{ item.sku ?? '—' }}
                                        </td>
                                        <td>{{ item.description }}</td>
                                        <td class="text-right of-mono">
                                            {{ formatNumber(item.quantity) }}
                                        </td>
                                        <td class="text-right of-mono">
                                            {{ item.requestedUnitPrice ?? '—' }}
                                        </td>
                                    </tr>
                                </tbody>
                            </v-table>
                            <p
                                v-for="violation in request.violations ?? []"
                                :key="`${violation.ruleId}-${violation.itemIndex}`"
                                class="rule-note"
                                :class="`is-${violation.level}`">
                                <v-icon
                                    :icon="violation.level === 'error' ? 'mdi-close-circle-outline' : 'mdi-alert-outline'"
                                    size="16" />
                                {{ RULE_LABEL[violation.ruleId] ?? violation.ruleId }}：{{ violation.message }}
                            </p>
                            <p
                                v-if="request.extraction.notes"
                                class="mt-3 text-body-2 of-muted">
                                備註：{{ request.extraction.notes }}
                            </p>
                        </v-card-text>
                        <v-card-text
                            v-else
                            class="of-muted">
                            尚未擷取到內容。{{ request.failureReason ? `原因：${request.failureReason}` : '' }}
                        </v-card-text>
                    </v-card>

                    <v-card
                        v-if="data?.quote"
                        class="mb-4">
                        <v-card-item>
                            <v-card-title>正式報價單 <span class="of-mono">{{ data.quote.quoteNo }}</span></v-card-title>
                        </v-card-item>
                        <v-card-text>
                            <v-table density="compact">
                                <tbody>
                                    <tr
                                        v-for="line in data.quote.lines"
                                        :key="line.sku">
                                        <td><span class="of-mono">{{ line.sku }}</span> {{ line.name }}</td>
                                        <td class="text-right of-mono">
                                            {{ formatNumber(line.quantity) }} × {{ line.unitPrice }}
                                        </td>
                                        <td class="text-right of-mono">
                                            {{ money(line.amount, data.quote.currency) }}
                                        </td>
                                    </tr>
                                </tbody>
                            </v-table>
                            <p class="text-right font-weight-bold mt-2 of-mono">
                                合計 {{ money(data.quote.totalAmount, data.quote.currency) }}
                            </p>
                        </v-card-text>
                    </v-card>
                </v-col>

                <v-col
                    cols="12"
                    md="5">
                    <v-card class="mb-4">
                        <v-card-item>
                            <v-card-title>客戶</v-card-title>
                        </v-card-item>
                        <v-card-text>
                            <template v-if="data?.customer">
                                <div class="font-weight-bold">
                                    {{ data.customer.companyName }}
                                </div>
                                <div class="text-body-2 of-muted mt-1">
                                    <v-icon
                                        :icon="data.customer.ownerName ? 'mdi-briefcase-account-outline' : 'mdi-account-question-outline'"
                                        size="16" />
                                    {{ data.customer.ownerName ? `負責業務：${data.customer.ownerName}` : '尚未指派業務' }}
                                </div>
                            </template>
                            <template v-else>
                                <p class="text-body-2 of-muted">
                                    寄件者不在客戶主檔，目前只有主管看得到這筆需求。
                                </p>
                                <v-btn
                                    v-if="can('approver') && request.extraction?.customer.email"
                                    prepend-icon="mdi-account-plus-outline"
                                    variant="outlined"
                                    class="mt-3"
                                    @click="createCustomerOpen = true">
                                    新增為客戶並指派業務
                                </v-btn>
                                <CreateCustomerDialog
                                    v-if="request.extraction"
                                    v-model="createCustomerOpen"
                                    :initial-company-name="request.extraction.customer.companyName"
                                    :initial-email="request.extraction.customer.email ?? ''"
                                    :initial-contact-name="request.extraction.customer.contactName"
                                    @created="refresh()" />
                            </template>
                        </v-card-text>
                    </v-card>

                    <v-card class="mb-4">
                        <v-card-item>
                            <v-card-title>原始信件</v-card-title>
                        </v-card-item>
                        <v-card-text>
                            <pre class="raw">{{ request.rawText }}</pre>
                        </v-card-text>
                    </v-card>

                    <v-card>
                        <v-card-item>
                            <v-card-title>處理歷程</v-card-title>
                        </v-card-item>
                        <v-card-text>
                            <v-timeline
                                density="compact"
                                side="end">
                                <v-timeline-item
                                    v-for="entry in data?.history ?? []"
                                    :key="entry.id"
                                    :dot-color="entry.failureType ? 'status-critical' : 'primary'"
                                    size="x-small">
                                    <div class="text-body-2 font-weight-medium">
                                        {{ ACTION_LABEL[entry.action] ?? entry.action }}
                                    </div>
                                    <div class="text-caption of-muted">
                                        {{ formatDateTime(entry.createdAt) }} · {{ entry.actorType === 'user' ? `${entry.actorName}` : '系統' }}
                                    </div>
                                    <div
                                        v-if="entry.failureType"
                                        class="text-caption text-status-critical">
                                        {{ FAILURE_LABEL[entry.failureType] }}
                                    </div>
                                </v-timeline-item>
                            </v-timeline>
                        </v-card-text>
                    </v-card>
                </v-col>
            </v-row>

            <v-dialog
                v-model="rejectOpen"
                max-width="480">
                <v-card>
                    <v-card-item>
                        <v-card-title>駁回這筆需求</v-card-title>
                    </v-card-item>
                    <v-card-text>
                        <v-textarea
                            v-model="rejectReason"
                            label="駁回原因"
                            placeholder="例如：客戶已改向其他供應商下單"
                            rows="3"
                            counter="500"
                            autofocus />
                        <p class="text-caption of-muted">
                            駁回後不會建立報價單，此需求也無法再變更。
                        </p>
                    </v-card-text>
                    <v-card-actions>
                        <v-spacer />
                        <v-btn @click="rejectOpen = false">
                            取消
                        </v-btn>
                        <v-btn
                            color="primary"
                            variant="flat"
                            :loading="busy"
                            :disabled="rejectReason.trim() === ''"
                            @click="confirmReject">
                            確認駁回
                        </v-btn>
                    </v-card-actions>
                </v-card>
            </v-dialog>
        </template>
    </div>
</template>

<style scoped>
.next-step {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 16px;
    margin-top: 16px;
    padding: 14px 16px;
    border-radius: var(--of-radius);
    background: #f5f8fc;
    border: 1px solid var(--of-rule-faint);
}

.next-icon {
    flex-shrink: 0;
}

.next-text {
    flex: 1;
    min-width: 220px;
}

.next-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 16px;
}

.facts dd {
    margin: 2px 0 0;
    font-weight: 500;
}

.rule-note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 10px 0 0;
    font-size: 0.85rem;
}

.rule-note .v-icon {
    margin-top: 2px;
}

.rule-note.is-error {
    color: #b42318;
}

.rule-note.is-warning {
    color: #8a5a00;
}

.raw {
    white-space: pre-wrap;
    word-break: break-word;
    font-family: inherit;
    font-size: 0.875rem;
}
</style>
