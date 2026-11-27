<script setup lang="ts">
type Quote = {
    id: string;
    quoteNo: string;
    requestId: string;
    customerName: string;
    currency: string;
    totalAmount: number;
    itemCount: number;
    approvedBy: string;
    ownerName: string | null;
    createdAt: string;
};

definePageMeta({ roles: ['sales', 'approver'] });
useHead({ title: '報價單 · Orderflow Agent' });

const { data: quotes, error } = await useFetch<Quote[]>('/api/quotes', { default: () => [] });

const total = computed(() => quotes.value.reduce((sum, quote) => sum + quote.totalAmount, 0));
</script>

<template>
    <div>
        <header class="mb-4">
            <h1 class="of-page-title">
                報價單
            </h1>
        </header>

        <v-alert
            v-if="error"
            type="error"
            class="mb-4">
            {{ errorMessage(error) }}
        </v-alert>

        <v-row class="mb-2">
            <v-col
                cols="6"
                md="3">
                <StatTile
                    label="報價單"
                    icon="mdi-file-document-check-outline"
                    :value="formatNumber(quotes.length)" />
            </v-col>
            <v-col
                cols="6"
                md="3">
                <StatTile
                    label="合計金額"
                    icon="mdi-cash-multiple"
                    :value="formatMoney(total)" />
            </v-col>
        </v-row>

        <v-card>
            <div class="table-scroll">
                <v-table
                    v-if="quotes.length > 0"
                    hover>
                    <thead>
                        <tr>
                            <th>報價單號</th>
                            <th>客戶</th>
                            <th>負責業務</th>
                            <th class="text-right">
                                品項
                            </th>
                            <th class="text-right">
                                金額
                            </th>
                            <th>核准人</th>
                            <th>建立時間</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="quote in quotes"
                            :key="quote.id"
                            class="row-link"
                            tabindex="0"
                            @click="navigateTo(`/requests/${quote.requestId}`)"
                            @keydown.enter="navigateTo(`/requests/${quote.requestId}`)">
                            <td class="font-weight-medium text-no-wrap of-mono">
                                {{ quote.quoteNo }}
                            </td>
                            <td>{{ quote.customerName }}</td>
                            <td>{{ quote.ownerName ?? '未指派' }}</td>
                            <td class="text-right num">
                                {{ quote.itemCount }}
                            </td>
                            <td class="text-right num text-no-wrap">
                                {{ formatMoney(quote.totalAmount, quote.currency) }}
                            </td>
                            <td>{{ quote.approvedBy }}</td>
                            <td class="text-medium-emphasis text-no-wrap">
                                {{ formatDateTime(quote.createdAt) }}
                            </td>
                        </tr>
                    </tbody>
                </v-table>
            </div>
            <div
                v-if="quotes.length === 0 && !error"
                class="text-center py-12">
                <v-icon
                    icon="mdi-file-document-outline"
                    size="40"
                    color="grey" />
                <p class="text-medium-emphasis mt-2">
                    目前沒有報價單。需求經主管核准後會出現在這裡。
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

.num {
    font-variant-numeric: tabular-nums;
}
</style>
