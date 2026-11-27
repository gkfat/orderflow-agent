<script setup lang="ts">
import type { RequestStatus } from '../../../shared/domain';
import type { SampleMail } from '../../utils/samples';

useHead({ title: '提交需求 · Orderflow Agent' });

const MIN_BODY_LENGTH = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STEPS = [
    { icon: 'mdi-creation-outline', title: 'AI 擷取欄位', body: '把信件內容轉成客戶、品項、數量、交期等結構化資料。' },
    { icon: 'mdi-shield-check-outline', title: '程式檢查業務規則', body: '產品是否存在、數量與價格是否在允許範圍、交期是否足夠。規則由程式判斷，不交給 AI。' },
    { icon: 'mdi-account-check-outline', title: '人員確認', body: '規則通過的需求進入「待審核」，由主管核准後才建立正式報價單；有問題的轉「需人工處理」。' },
];

const { can } = useSession();
const form = reactive({ senderName: '', senderEmail: '', subject: '', body: '' });
const submitting = ref(false);
const submitError = ref<string | null>(null);
const result = ref<{ status: RequestStatus | null; visible: boolean } | null>(null);

const emailError = computed(() => (form.senderEmail.trim() !== '' && !EMAIL_PATTERN.test(form.senderEmail.trim()) ? 'Email 格式不正確' : undefined));
const canSubmit = computed(() => EMAIL_PATTERN.test(form.senderEmail.trim())
    && form.body.trim().length >= MIN_BODY_LENGTH
    && !submitting.value);

function applySample(sample: SampleMail): void {
    Object.assign(form, {
        senderName: sample.senderName, senderEmail: sample.senderEmail, subject: sample.subject, body: sample.body,
    });
}

function resetForm(): void {
    Object.assign(form, { senderName: '', senderEmail: '', subject: '', body: '' });
}

async function submit(): Promise<void> {
    if (!canSubmit.value) return;

    submitting.value = true;
    submitError.value = null;
    result.value = null;

    try {
        const created = await $fetch<{ id: string | null; status: RequestStatus | null }>('/api/webhooks/requests', {
            method: 'POST',
            // A fresh source ID per form submission; resubmitting the same ID is ignored server-side
            body: { sourceId: `form-${crypto.randomUUID()}`, channel: 'form', text: composeMail(form) },
        });

        resetForm();
        await refreshNuxtData('request-counts');

        // Open the request only if this identity may see it (sender's customer may belong to someone else)
        const visible = created.id !== null && can('sales', 'approver')
            && await $fetch(`/api/requests/${created.id}`).then(() => true, () => false);

        if (visible) {
            await navigateTo(`/requests/${created.id}`);

            return;
        }

        result.value = { status: created.status, visible: false };
    } catch (cause) {
        console.error('[requests/new] submit failed:', cause);
        submitError.value = errorMessage(cause);
    } finally {
        submitting.value = false;
    }
}
</script>

<template>
    <div>
        <header class="mb-4">
            <h1 class="of-page-title">
                提交需求
            </h1>
        </header>
        <v-row>
            <v-col
                cols="12"
                md="7">
                <v-card>
                    <v-card-text>
                        <div class="text-body-2 mb-2">
                            套用範例
                        </div>
                        <div class="d-flex flex-wrap ga-2 mb-4">
                            <v-chip
                                v-for="sample in SAMPLE_REQUESTS"
                                :key="sample.title"
                                prepend-icon="mdi-text-box-outline"
                                :disabled="submitting"
                                @click="applySample(sample)">
                                {{ sample.title }}
                            </v-chip>
                        </div>
                        <v-row dense>
                            <v-col
                                cols="12"
                                sm="5">
                                <v-text-field
                                    v-model="form.senderName"
                                    label="寄件者姓名"
                                    placeholder="王志明"
                                    :disabled="submitting" />
                            </v-col>
                            <v-col
                                cols="12"
                                sm="7">
                                <v-text-field
                                    v-model="form.senderEmail"
                                    label="寄件者 Email"
                                    type="email"
                                    placeholder="buyer@company.example"
                                    hint="系統依此 Email 對應客戶與負責業務"
                                    persistent-hint
                                    :error-messages="emailError"
                                    :disabled="submitting" />
                            </v-col>
                            <v-col cols="12">
                                <v-text-field
                                    v-model="form.subject"
                                    label="主旨"
                                    placeholder="詢價 - 螺栓與軸承"
                                    :disabled="submitting" />
                            </v-col>
                            <v-col cols="12">
                                <v-textarea
                                    v-model="form.body"
                                    label="內容"
                                    rows="9"
                                    counter="20000"
                                    :disabled="submitting"
                                    placeholder="例如：您好，想詢價 BLT-M8-30 螺栓 2000 支，希望 12/20 前到貨…" />
                            </v-col>
                        </v-row>
                        <v-alert
                            v-if="result"
                            type="success"
                            variant="tonal"
                            class="mb-3">
                            需求已進入系統<template v-if="result.status">，目前狀態：{{ STATUS_LABEL[result.status] }}</template>。
                            {{ can('sales')
                                ? '這位寄件者不是你負責的客戶，將由負責業務或主管處理。'
                                : '接下來由負責業務與主管依流程處理。' }}
                        </v-alert>
                        <v-alert
                            v-if="submitError"
                            type="error"
                            density="compact"
                            class="mb-3">
                            {{ submitError }}
                        </v-alert>
                        <v-btn
                            color="primary"
                            size="large"
                            block
                            :loading="submitting"
                            :disabled="!canSubmit"
                            @click="submit">
                            送出並開始處理
                            <template #loader>
                                <v-progress-circular
                                    indeterminate
                                    size="20"
                                    width="2"
                                    class="mr-2" />
                                AI 擷取中，約需數秒…
                            </template>
                        </v-btn>
                        <p class="text-caption text-medium-emphasis mt-2">
                            僅限模擬資料，請勿輸入真實個資。每日提交次數有上限。
                        </p>
                    </v-card-text>
                </v-card>
            </v-col>
            <v-col
                cols="12"
                md="5">
                <v-card>
                    <v-card-item>
                        <v-card-title class="text-subtitle-1 font-weight-medium">
                            送出後會發生什麼
                        </v-card-title>
                    </v-card-item>
                    <v-card-text>
                        <ol class="steps">
                            <li
                                v-for="(step, index) in STEPS"
                                :key="step.title"
                                class="d-flex ga-3 mb-4">
                                <v-avatar
                                    color="primary"
                                    variant="tonal"
                                    size="36">
                                    <v-icon :icon="step.icon" />
                                </v-avatar>
                                <div>
                                    <div class="font-weight-medium">
                                        {{ index + 1 }}. {{ step.title }}
                                    </div>
                                    <div class="text-body-2 text-medium-emphasis">
                                        {{ step.body }}
                                    </div>
                                </div>
                            </li>
                        </ol>
                        <v-alert
                            type="info"
                            variant="tonal"
                            density="compact">
                            每一步都會寫入處理歷程，負責業務與主管可在需求頁面查看。
                        </v-alert>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>
    </div>
</template>

<style scoped>
.steps {
    list-style: none;
    padding: 0;
    margin: 0;
}
</style>
