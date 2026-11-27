<script setup lang="ts">
import type {
    Extraction,
    RuleViolation,
} from '../../shared/domain';

export type CorrectionProduct = {
    sku: string;
    name: string;
    unit: string;
    listPrice: number;
    maxDiscountRate: number;
    moq: number;
    maxOrderQty: number;
    active: boolean;
};

const props = defineProps<{
    initial: Extraction | null;
    products: CorrectionProduct[];
    violations: RuleViolation[];
    saving: boolean;
}>();

const emit = defineEmits<{ submit: [extraction: Extraction] }>();

function emptyExtraction(): Extraction {
    return {
        customer: { companyName: '', contactName: null, email: null },
        items: [{ sku: null, description: '', quantity: 1, requestedUnitPrice: null }],
        requestedDeliveryDate: null,
        currency: null,
        notes: null,
    };
}

// Deep copy so edits never touch the server snapshot
const draft = ref<Extraction>(structuredClone(toRaw(props.initial) ?? emptyExtraction()));

const productOptions = computed(() => props.products
    .filter((product) => product.active)
    .map((product) => ({ value: product.sku, title: product.sku, subtitle: product.name })));

const productBySku = computed(() => new Map(props.products.map((product) => [product.sku, product])));

// Rule results belong to the version that was checked; once an item is edited they may no longer apply
const touched = ref(new Set<number>());

function issuesFor(index: number): RuleViolation[] {
    if (touched.value.has(index)) return [];

    return props.violations.filter((violation) => violation.itemIndex === index);
}

const generalIssues = computed(() => props.violations.filter((violation) => violation.itemIndex === null));

function markTouched(index: number): void {
    touched.value = new Set(touched.value).add(index);
}

function floorPrice(product: CorrectionProduct): number {
    return Math.round(product.listPrice * (1 - product.maxDiscountRate) * 100) / 100;
}

/** One-line reference for the chosen part, so the reviewer can fix quantity / price without leaving the form. */
function productFacts(sku: string | null): string | null {
    const product = sku === null ? undefined : productBySku.value.get(sku);

    if (!product) return null;

    return `${product.name} · 牌價 ${product.listPrice} · 底價 ${floorPrice(product)} · 最低 ${formatNumber(product.moq)} · 上限 ${formatNumber(product.maxOrderQty)} ${product.unit}`;
}

function addItem(): void {
    draft.value.items.push({ sku: null, description: '新增品項', quantity: 1, requestedUnitPrice: null });
    markTouched(draft.value.items.length - 1);
}

function removeItem(index: number): void {
    draft.value.items.splice(index, 1);
    // Indexes shift after a removal: hide all per-item results until the next check
    touched.value = new Set(draft.value.items.map((_, itemIndex) => itemIndex));
}

function nullIfBlank(value: string | null): string | null {
    return value === null || value.trim() === '' ? null : value.trim();
}

function submit(): void {
    const value = draft.value;

    emit('submit', {
        ...value,
        customer: {
            companyName: value.customer.companyName.trim(),
            contactName: nullIfBlank(value.customer.contactName),
            email: nullIfBlank(value.customer.email),
        },
        items: value.items.map((item) => ({
            ...item,
            quantity: Number(item.quantity),
            requestedUnitPrice: item.requestedUnitPrice === null || String(item.requestedUnitPrice) === ''
                ? null
                : Number(item.requestedUnitPrice),
        })),
        requestedDeliveryDate: nullIfBlank(value.requestedDeliveryDate),
        notes: nullIfBlank(value.notes),
    });
}

// A fresh rule result arrives after each save: show it again for every item
watch(() => props.violations, () => {
    touched.value = new Set();
});
</script>

<template>
    <v-form @submit.prevent="submit">
        <div
            v-if="generalIssues.length > 0"
            class="mb-4">
            <p
                v-for="issue in generalIssues"
                :key="issue.ruleId"
                class="issue"
                :class="`is-${issue.level}`">
                <v-icon
                    :icon="issue.level === 'error' ? 'mdi-close-circle-outline' : 'mdi-alert-outline'"
                    size="16" />
                {{ issue.message }}
            </p>
        </div>

        <div class="of-label mb-2">
            訂單資訊
        </div>
        <v-row dense>
            <v-col
                cols="12"
                sm="6">
                <v-text-field
                    v-model="draft.customer.companyName"
                    label="客戶公司" />
            </v-col>
            <v-col
                cols="12"
                sm="6">
                <v-text-field
                    v-model="draft.customer.email"
                    label="Email" />
            </v-col>
            <v-col
                cols="12"
                sm="6">
                <v-text-field
                    v-model="draft.requestedDeliveryDate"
                    type="date"
                    label="需求交期" />
            </v-col>
            <v-col
                cols="12"
                sm="6">
                <v-select
                    v-model="draft.currency"
                    :items="['TWD', 'USD']"
                    label="幣別"
                    hint="價目表僅有 TWD"
                    persistent-hint
                    clearable />
            </v-col>
        </v-row>

        <div class="of-label mt-4 mb-2">
            品項
        </div>
        <div
            v-for="(item, index) in draft.items"
            :key="index"
            class="item"
            :class="{ 'has-error': issuesFor(index).some((issue) => issue.level === 'error') }">
            <div class="item-head">
                <span class="item-source">
                    <span class="of-label">原文</span>
                    {{ item.description }}
                </span>
                <v-btn
                    icon="mdi-trash-can-outline"
                    variant="text"
                    size="small"
                    :disabled="draft.items.length === 1"
                    :aria-label="`移除品項：${item.description}`"
                    @click="removeItem(index)" />
            </div>
            <div class="item-fields">
                <v-autocomplete
                    v-model="item.sku"
                    :items="productOptions"
                    label="料號"
                    placeholder="輸入料號或品名"
                    variant="outlined"
                    density="comfortable"
                    hide-details
                    class="field-sku"
                    @update:model-value="markTouched(index)">
                    <template #item="{ props: itemProps, item: option }">
                        <v-list-item
                            v-bind="itemProps"
                            :title="option.raw.title"
                            :subtitle="option.raw.subtitle" />
                    </template>
                </v-autocomplete>
                <v-text-field
                    v-model.number="item.quantity"
                    type="number"
                    label="數量"
                    :suffix="item.sku ? productBySku.get(item.sku)?.unit : undefined"
                    hide-details
                    class="field-qty"
                    @update:model-value="markTouched(index)" />
                <v-text-field
                    v-model.number="item.requestedUnitPrice"
                    type="number"
                    label="指定單價"
                    placeholder="依牌價"
                    hide-details
                    class="field-price"
                    @update:model-value="markTouched(index)" />
            </div>
            <p
                v-if="productFacts(item.sku)"
                class="item-facts">
                {{ productFacts(item.sku) }}
            </p>
            <p
                v-for="issue in issuesFor(index)"
                :key="issue.ruleId"
                class="issue"
                :class="`is-${issue.level}`">
                <v-icon
                    :icon="issue.level === 'error' ? 'mdi-close-circle-outline' : 'mdi-alert-outline'"
                    size="16" />
                {{ issue.message }}
            </p>
        </div>
        <v-btn
            variant="text"
            prepend-icon="mdi-plus"
            class="mb-4"
            @click="addItem">
            新增品項
        </v-btn>

        <div class="form-actions">
            <v-btn
                type="submit"
                color="primary"
                variant="flat"
                :loading="saving">
                儲存並重新檢查
            </v-btn>
            <span class="text-caption of-muted">規則全部通過後，會自動送主管核准。</span>
        </div>
    </v-form>
</template>

<style scoped>
.item {
    border: 1px solid var(--of-rule);
    border-radius: var(--of-radius);
    padding: 10px 12px 12px;
    margin-bottom: 10px;
}

.item.has-error {
    border-color: #e4a08a;
    box-shadow: inset 3px 0 0 #c9622e;
}

.item-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
}

.item-source {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-weight: 600;
    min-width: 0;
}

.item-fields {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
}

@media (max-width: 600px) {
    .item-fields {
        grid-template-columns: 1fr 1fr;
    }

    .field-sku {
        grid-column: 1 / -1;
    }
}

.item-facts {
    margin: 8px 0 0;
    font-size: 0.75rem;
    color: var(--of-ink-soft);
}

.issue {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 8px 0 0;
    font-size: 0.85rem;
    line-height: 1.5;
}

.issue .v-icon {
    margin-top: 2px;
}

.issue.is-error {
    color: #b42318;
}

.issue.is-warning {
    color: #8a5a00;
}

.form-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
}
</style>
