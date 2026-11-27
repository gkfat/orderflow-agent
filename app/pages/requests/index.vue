<script setup lang="ts">
import {
    REQUEST_STATUSES,
} from '../../../shared/domain';
import type {
    Extraction,
    RequestStatus,
} from '../../../shared/domain';

type RequestRow = {
    id: string;
    sourceId: string;
    channel: string;
    status: RequestStatus;
    extraction: Extraction | null;
    failureType: string | null;
    createdAt: string;
    updatedAt: string;
};

type Tab = { value: RequestStatus | 'all'; title: string };

definePageMeta({ roles: ['sales', 'approver'] });
useHead({ title: '需求 · Orderflow Agent' });

const TABS: Tab[] = [
    { value: 'pending_approval', title: '待審核' },
    { value: 'needs_review', title: '需人工處理' },
    { value: 'failed', title: '失敗' },
    { value: 'approved', title: '已核准' },
    { value: 'rejected', title: '已駁回' },
    { value: 'all', title: '全部' },
];

const route = useRoute();
const router = useRouter();

function parseStatus(value: unknown): RequestStatus | 'all' {
    return REQUEST_STATUSES.find((status) => status === value) ?? 'all';
}

const tab = computed({
    get: () => parseStatus(route.query.status),
    set: (value: RequestStatus | 'all') => {
        router.replace({ query: value === 'all' ? {} : { status: value } });
    },
});

const { data: rows, error, refresh } = await useFetch<RequestRow[]>('/api/requests', {
    query: computed(() => (tab.value === 'all' ? {} : { status: tab.value })),
    default: () => [],
});
const { data: counts, refresh: refreshCounts } = await useFetch<Record<RequestStatus, number>>('/api/requests/counts', { key: 'request-counts' });

const total = computed(() => Object.values(counts.value ?? {}).reduce((sum, value) => sum + value, 0));

function countFor(value: Tab['value']): number {
    if (value === 'all') return total.value;

    return counts.value?.[value] ?? 0;
}

async function reload(): Promise<void> {
    await Promise.all([refresh(), refreshCounts()]);
}
</script>

<template>
    <div>
        <header class="d-flex align-center flex-wrap ga-3 mb-4">
            <div>
                <h1 class="of-page-title">
                    需求
                </h1>
            </div>
            <v-spacer />
            <v-btn
                icon="mdi-refresh"
                variant="text"
                aria-label="重新整理"
                @click="reload" />
            <v-btn
                color="primary"
                prepend-icon="mdi-email-plus-outline"
                to="/requests/new">
                提交需求
            </v-btn>
        </header>

        <v-card>
            <v-tabs
                v-model="tab"
                show-arrows
                color="primary">
                <v-tab
                    v-for="item in TABS"
                    :key="item.value"
                    :value="item.value">
                    {{ item.title }}
                    <v-badge
                        :content="countFor(item.value)"
                        inline
                        color="grey-lighten-2" />
                </v-tab>
            </v-tabs>
            <v-divider />

            <v-alert
                v-if="error"
                type="error"
                class="ma-4">
                {{ errorMessage(error) }}
            </v-alert>

            <div class="table-scroll">
                <v-table
                    v-if="rows.length > 0"
                    hover>
                    <thead>
                        <tr>
                            <th>客戶</th>
                            <th>品項</th>
                            <th>狀態</th>
                            <th>收到時間</th>
                            <th>最後更新</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="row in rows"
                            :key="row.id"
                            class="row-link"
                            tabindex="0"
                            @click="navigateTo(`/requests/${row.id}`)"
                            @keydown.enter="navigateTo(`/requests/${row.id}`)">
                            <td class="font-weight-medium">
                                {{ row.extraction?.customer.companyName ?? '（尚未擷取）' }}
                            </td>
                            <td>{{ row.extraction ? `${row.extraction.items.length} 項` : '—' }}</td>
                            <td>
                                <StatusChip :status="row.status" />
                            </td>
                            <td class="text-medium-emphasis">
                                {{ formatDateTime(row.createdAt) }}
                            </td>
                            <td class="text-medium-emphasis">
                                {{ formatRelative(row.updatedAt) }}
                            </td>
                        </tr>
                    </tbody>
                </v-table>
            </div>
            <div
                v-if="rows.length === 0 && !error"
                class="text-center py-12">
                <v-icon
                    icon="mdi-inbox-outline"
                    size="40"
                    color="grey" />
                <p class="text-medium-emphasis mt-2">
                    這個分類目前沒有需求
                </p>
            </div>
        </v-card>
    </div>
</template>

<style scoped>
.table-scroll {
    overflow-x: auto;
}

.row-link {
    cursor: pointer;
}

.row-link td {
    white-space: nowrap;
}
</style>
