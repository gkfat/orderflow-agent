<script setup lang="ts">
type Customer = {
    id: string;
    companyName: string;
    email: string;
    contactName: string | null;
    phone: string | null;
    notes: string | null;
    ownerId: string | null;
    ownerName: string | null;
    requests: number;
    openRequests: number;
    quoteAmount: number;
    lastRequestAt: string | null;
};

definePageMeta({ roles: ['sales', 'approver'] });

const { can, users } = useSession();
const isManager = computed(() => can('approver'));

useHead({ title: computed(() => `${isManager.value ? '客戶管理' : '我的客戶'} · Orderflow Agent`) });

const filter = ref<'all' | 'unassigned'>('all');
const search = ref('');

const { data: customers, error, refresh } = await useFetch<Customer[]>('/api/customers', {
    query: { filter },
    default: () => [],
});

const filtered = computed(() => {
    const keyword = search.value.trim().toLowerCase();

    if (keyword === '') return customers.value;

    return customers.value.filter((customer) => [customer.companyName, customer.email, customer.contactName ?? '']
        .some((field) => field.toLowerCase().includes(keyword)));
});

const salesOptions = computed(() => [
    { title: '（未指派）', value: null },
    ...users.value.filter((user) => user.role === 'sales').map((user) => ({ title: user.name, value: user.id })),
]);

const actionError = ref<string | null>(null);
const notice = ref<string | null>(null);
const assigning = ref<string | null>(null);

async function assign(customer: Customer, ownerId: string | null): Promise<void> {
    if (ownerId === customer.ownerId) return;

    assigning.value = customer.id;
    actionError.value = null;

    try {
        // expectedOwnerId: rejected (409) if someone reassigned this customer after the list was loaded
        await $fetch(`/api/customers/${customer.id}/assign`, {
            method: 'POST',
            body: { ownerId, expectedOwnerId: customer.ownerId },
        });
        notice.value = `已將「${customer.companyName}」指派給 ${ownerId ? users.value.find((user) => user.id === ownerId)?.name : '（未指派）'}`;
    } catch (cause) {
        console.error('[customers] assign failed:', cause);
        actionError.value = errorMessage(cause);
    } finally {
        assigning.value = null;
        await refresh();
    }
}

// Contact editing
const editing = ref<Customer | null>(null);
const editOpen = computed({
    get: () => editing.value !== null,
    set: (value: boolean) => {
        if (!value) editing.value = null;
    },
});
const draft = reactive({ contactName: '', phone: '', notes: '' });
const saving = ref(false);
const editError = ref<string | null>(null);

function startEdit(customer: Customer): void {
    editing.value = customer;
    draft.contactName = customer.contactName ?? '';
    draft.phone = customer.phone ?? '';
    draft.notes = customer.notes ?? '';
    editError.value = null;
}

async function saveEdit(): Promise<void> {
    if (!editing.value) return;

    saving.value = true;
    editError.value = null;

    try {
        await $fetch(`/api/customers/${editing.value.id}`, { method: 'PATCH', body: { ...draft } });
        editing.value = null;
        await refresh();
    } catch (cause) {
        console.error('[customers] save failed:', cause);
        editError.value = errorMessage(cause);
    } finally {
        saving.value = false;
    }
}

const createOpen = ref(false);

async function onCreated(result: { linkedRequests: number }): Promise<void> {
    notice.value = result.linkedRequests > 0 ? `已建立客戶，並歸入 ${result.linkedRequests} 筆既有需求。` : '已建立客戶。';
    await refresh();
}
</script>

<template>
    <div>
        <header class="d-flex align-center flex-wrap ga-3 mb-4">
            <div>
                <h1 class="of-page-title">
                    {{ isManager ? '客戶管理' : '我的客戶' }}
                </h1>
            </div>
            <v-spacer />
            <v-btn
                v-if="isManager"
                color="primary"
                prepend-icon="mdi-account-plus-outline"
                @click="createOpen = true">
                新增客戶
            </v-btn>
        </header>

        <v-alert
            v-if="notice"
            type="success"
            variant="tonal"
            closable
            class="mb-4"
            @click:close="notice = null">
            {{ notice }}
        </v-alert>
        <v-alert
            v-if="actionError || error"
            type="error"
            closable
            class="mb-4"
            @click:close="actionError = null">
            {{ actionError ?? errorMessage(error) }}
        </v-alert>

        <v-card>
            <div class="d-flex align-center flex-wrap ga-3 pa-3">
                <v-btn-toggle
                    v-if="isManager"
                    v-model="filter"
                    mandatory
                    density="comfortable"
                    variant="outlined"
                    color="primary"
                    divided>
                    <v-btn value="all">
                        全部
                    </v-btn>
                    <v-btn value="unassigned">
                        未指派
                    </v-btn>
                </v-btn-toggle>
                <v-text-field
                    v-model="search"
                    prepend-inner-icon="mdi-magnify"
                    placeholder="搜尋公司、Email、聯絡人"
                    hide-details
                    density="compact"
                    style="max-width: 320px" />
            </div>
            <v-divider />
            <div class="table-scroll">
                <v-table v-if="filtered.length > 0">
                    <thead>
                        <tr>
                            <th>客戶</th>
                            <th>聯絡資訊</th>
                            <th v-if="isManager">
                                負責業務
                            </th>
                            <th class="text-right">
                                進行中需求
                            </th>
                            <th class="text-right">
                                累計報價
                            </th>
                            <th>最近需求</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="customer in filtered"
                            :key="customer.id">
                            <td>
                                <div class="font-weight-medium">
                                    {{ customer.companyName }}
                                </div>
                                <div class="text-caption text-medium-emphasis">
                                    {{ customer.email }}
                                </div>
                            </td>
                            <td>
                                <div>{{ customer.contactName ?? '—' }}</div>
                                <div class="text-caption text-medium-emphasis">
                                    {{ customer.phone ?? '' }}
                                </div>
                            </td>
                            <td
                                v-if="isManager"
                                style="min-width: 190px">
                                <v-select
                                    :model-value="customer.ownerId"
                                    :items="salesOptions"
                                    :loading="assigning === customer.id"
                                    :disabled="assigning !== null"
                                    density="compact"
                                    hide-details
                                    :aria-label="`${customer.companyName} 的負責業務`"
                                    @update:model-value="(value: string | null) => assign(customer, value)" />
                            </td>
                            <td class="text-right num">
                                <v-chip
                                    v-if="customer.openRequests > 0"
                                    size="small"
                                    color="status-warning"
                                    prepend-icon="mdi-clock-outline"
                                    label>
                                    {{ customer.openRequests }}
                                </v-chip>
                                <span v-else>0</span>
                            </td>
                            <td class="text-right num">
                                {{ formatMoney(customer.quoteAmount) }}
                            </td>
                            <td class="text-medium-emphasis text-no-wrap">
                                {{ customer.lastRequestAt ? formatRelative(customer.lastRequestAt) : '—' }}
                            </td>
                            <td>
                                <v-btn
                                    icon="mdi-pencil-outline"
                                    variant="text"
                                    size="small"
                                    :aria-label="`編輯 ${customer.companyName} 聯絡資料`"
                                    @click="startEdit(customer)" />
                            </td>
                        </tr>
                    </tbody>
                </v-table>
            </div>
            <div
                v-if="filtered.length === 0 && !error"
                class="text-center py-12">
                <v-icon
                    icon="mdi-account-group-outline"
                    size="40"
                    color="grey" />
                <p class="text-medium-emphasis mt-2">
                    {{ filter === 'unassigned' ? '所有客戶都已指派業務' : '沒有符合的客戶' }}
                </p>
            </div>
        </v-card>

        <v-dialog
            v-model="editOpen"
            max-width="520">
            <v-card v-if="editing">
                <v-card-title>{{ editing.companyName }}</v-card-title>
                <v-card-subtitle>聯絡資料（公司名稱與 Email 由主檔管理）</v-card-subtitle>
                <v-card-text>
                    <v-text-field
                        v-model="draft.contactName"
                        label="聯絡人" />
                    <v-text-field
                        v-model="draft.phone"
                        label="電話" />
                    <v-textarea
                        v-model="draft.notes"
                        label="備註"
                        rows="3"
                        counter="2000" />
                    <v-alert
                        v-if="editError"
                        type="error"
                        density="compact">
                        {{ editError }}
                    </v-alert>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn @click="editing = null">
                        取消
                    </v-btn>
                    <v-btn
                        color="primary"
                        variant="flat"
                        :loading="saving"
                        @click="saveEdit">
                        儲存
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <CreateCustomerDialog
            v-if="isManager"
            v-model="createOpen"
            @created="onCreated" />
    </div>
</template>

<style scoped>
.table-scroll {
    overflow-x: auto;
}

.num {
    font-variant-numeric: tabular-nums;
}
</style>
