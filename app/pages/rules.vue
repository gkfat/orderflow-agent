<script setup lang="ts">
import type { RuleLevel } from '../../shared/domain';

type RuleRow = {
    id: string;
    name: string;
    description: string;
    defaultLevel: RuleLevel;
    locked: boolean;
    enabled: boolean;
    level: RuleLevel;
    version: number;
    updatedBy: string | null;
    updatedAt: string | null;
};

definePageMeta({ roles: ['approver'] });
useHead({ title: '業務規則 · Orderflow Agent' });

const { data: rules, error, refresh } = await useFetch<RuleRow[]>('/api/rule-settings', { default: () => [] });

const saving = ref<string | null>(null);
const notice = ref<{ type: 'success' | 'error'; text: string } | null>(null);

async function save(rule: RuleRow, change: { enabled?: boolean; level?: RuleLevel }): Promise<void> {
    const next = { enabled: change.enabled ?? rule.enabled, level: change.level ?? rule.level };

    if (next.enabled === rule.enabled && next.level === rule.level) return;

    saving.value = rule.id;
    notice.value = null;

    try {
        // expectedVersion: rejected (409) if another manager changed this rule after the page loaded
        await $fetch(`/api/rule-settings/${rule.id}`, {
            method: 'PUT',
            body: { ...next, expectedVersion: rule.version },
        });
        notice.value = {
            type: 'success',
            text: `${rule.id} ${rule.name}：${next.enabled ? (next.level === 'error' ? '退回' : '提醒') : '停用'}。之後的檢核會套用新設定。`,
        };
    } catch (cause) {
        console.error('[rules] save failed:', cause);
        notice.value = { type: 'error', text: errorMessage(cause) };
    } finally {
        saving.value = null;
        await refresh();
    }
}

function isDefault(rule: RuleRow): boolean {
    return rule.enabled && rule.level === rule.defaultLevel;
}
</script>

<template>
    <div>
        <header class="mb-4">
            <h1 class="of-page-title">
                業務規則
            </h1>
        </header>

        <v-alert
            v-if="notice"
            :type="notice.type"
            variant="tonal"
            density="compact"
            closable
            class="mb-4"
            @click:close="notice = null">
            {{ notice.text }}
        </v-alert>
        <v-alert
            v-if="error"
            type="error"
            class="mb-4">
            {{ errorMessage(error) }}
        </v-alert>

        <v-card>
            <div class="table-scroll">
                <table class="rules">
                    <thead>
                        <tr>
                            <th>規則</th>
                            <th class="col-switch">
                                啟用
                            </th>
                            <th class="col-level">
                                違反時
                            </th>
                            <th class="col-meta">
                                最後變更
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="rule in rules"
                            :key="rule.id"
                            :class="{ 'is-off': !rule.enabled }">
                            <td>
                                <div class="rule-title">
                                    <span class="of-mono rule-id">{{ rule.id }}</span>
                                    <span class="font-weight-bold">{{ rule.name }}</span>
                                    <v-chip
                                        v-if="!rule.locked && !isDefault(rule)"
                                        size="x-small"
                                        label
                                        variant="outlined">
                                        已調整
                                    </v-chip>
                                </div>
                                <div class="text-body-2 of-muted">
                                    {{ rule.description }}
                                </div>
                            </td>
                            <template v-if="rule.locked">
                                <td
                                    colspan="2"
                                    class="locked">
                                    <v-icon
                                        icon="mdi-lock-outline"
                                        size="16" />
                                    固定退回，報價計價必須
                                </td>
                            </template>
                            <template v-else>
                                <td class="col-switch">
                                    <v-switch
                                        :model-value="rule.enabled"
                                        color="primary"
                                        density="compact"
                                        hide-details
                                        inset
                                        :disabled="saving !== null"
                                        :aria-label="`${rule.id} ${rule.name} 啟用`"
                                        @update:model-value="(value) => save(rule, { enabled: Boolean(value) })" />
                                </td>
                                <td class="col-level">
                                    <v-btn-toggle
                                        :model-value="rule.level"
                                        mandatory
                                        density="compact"
                                        variant="outlined"
                                        divided
                                        :disabled="!rule.enabled || saving !== null"
                                        @update:model-value="(value: RuleLevel) => save(rule, { level: value })">
                                        <v-btn
                                            value="error"
                                            size="small">
                                            退回
                                        </v-btn>
                                        <v-btn
                                            value="warning"
                                            size="small">
                                            提醒
                                        </v-btn>
                                    </v-btn-toggle>
                                </td>
                            </template>
                            <td class="col-meta text-caption of-muted">
                                <template v-if="rule.updatedAt">
                                    {{ rule.updatedBy ?? '—' }}<br>{{ formatRelative(rule.updatedAt) }}
                                </template>
                                <template v-else>
                                    預設
                                </template>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </v-card>

        <dl class="legend text-body-2 of-muted">
            <div>
                <dt>退回</dt>
                <dd>轉「需人工處理」，由負責業務修正後才送主管核准。</dd>
            </div>
            <div>
                <dt>提醒</dt>
                <dd>照常送主管核准，並在需求頁標示給主管看。</dd>
            </div>
            <div>
                <dt>停用</dt>
                <dd>不再檢查。已在流程中的需求不受影響，新的檢核才套用。</dd>
            </div>
        </dl>
    </div>
</template>

<style scoped>
.table-scroll {
    overflow-x: auto;
}

.rules {
    width: 100%;
    border-collapse: collapse;
}

.rules th {
    text-align: left;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: var(--of-ink-faint);
    background: #f7f9fc;
    padding: 10px 16px;
    border-bottom: 1px solid var(--of-rule);
}

.rules td {
    padding: 14px 16px;
    border-bottom: 1px solid var(--of-rule-faint);
    vertical-align: middle;
}

.rules tr:last-child td {
    border-bottom: 0;
}

.rule-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 2px;
}

.rule-id {
    color: var(--of-ink-soft);
}

.is-off .rule-title,
.is-off .of-muted {
    opacity: 0.55;
}

.col-switch {
    width: 88px;
}

.col-level {
    width: 160px;
    white-space: nowrap;
}

.col-meta {
    width: 130px;
    white-space: nowrap;
}

.locked {
    color: var(--of-ink-soft);
    font-size: 0.85rem;
    white-space: nowrap;
}

.legend {
    display: grid;
    gap: 6px;
    margin-top: 20px;
}

.legend div {
    display: flex;
    gap: 12px;
}

.legend dt {
    font-weight: 700;
    color: var(--of-ink);
    width: 3em;
    flex-shrink: 0;
}

.legend dd {
    margin: 0;
}
</style>
