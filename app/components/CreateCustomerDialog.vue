<script setup lang="ts">
const props = defineProps<{
    initialCompanyName?: string;
    initialEmail?: string;
    initialContactName?: string | null;
}>();

const emit = defineEmits<{ created: [result: { id: string; linkedRequests: number }] }>();

const open = defineModel<boolean>({ required: true });

const { users } = useSession();
const salesOptions = computed(() => users.value
    .filter((user) => user.role === 'sales')
    .map((user) => ({ title: user.name, value: user.id })));

const companyName = ref('');
const email = ref('');
const contactName = ref('');
const ownerId = ref<string | null>(null);
const saving = ref(false);
const error = ref<string | null>(null);

watch(open, (isOpen) => {
    if (!isOpen) return;
    companyName.value = props.initialCompanyName ?? '';
    email.value = props.initialEmail ?? '';
    contactName.value = props.initialContactName ?? '';
    ownerId.value = null;
    error.value = null;
}, { immediate: true });

async function submit(): Promise<void> {
    saving.value = true;
    error.value = null;

    try {
        const result = await $fetch<{ id: string; linkedRequests: number }>('/api/customers', {
            method: 'POST',
            body: {
                companyName: companyName.value,
                email: email.value,
                contactName: contactName.value.trim() === '' ? null : contactName.value,
                ownerId: ownerId.value,
            },
        });

        emit('created', result);
        open.value = false;
    } catch (cause) {
        console.error('[CreateCustomerDialog] create failed:', cause);
        error.value = errorMessage(cause);
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <v-dialog
        v-model="open"
        max-width="520">
        <v-card>
            <v-card-title>新增客戶並指派業務</v-card-title>
            <v-card-subtitle class="text-wrap">
                同一個 Email 只能建立一位客戶。這位寄件者過去的需求會一併歸到此客戶。
            </v-card-subtitle>
            <v-card-text>
                <v-text-field
                    v-model="companyName"
                    label="公司名稱" />
                <v-text-field
                    v-model="email"
                    label="Email"
                    type="email" />
                <v-text-field
                    v-model="contactName"
                    label="聯絡人（選填）" />
                <v-select
                    v-model="ownerId"
                    :items="salesOptions"
                    label="負責業務"
                    hint="暫不指派時，只有主管看得到此客戶的需求"
                    persistent-hint
                    clearable />
                <v-alert
                    v-if="error"
                    type="error"
                    density="compact"
                    class="mt-4">
                    {{ error }}
                </v-alert>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <v-btn @click="open = false">
                    取消
                </v-btn>
                <v-btn
                    color="primary"
                    variant="flat"
                    :loading="saving"
                    :disabled="companyName.trim() === '' || email.trim() === ''"
                    @click="submit">
                    建立
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
