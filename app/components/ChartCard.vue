<script setup lang="ts">
defineProps<{
    title: string;
    subtitle?: string;
    empty?: boolean;
}>();

const view = ref<'chart' | 'table'>('chart');
</script>

<template>
    <v-card class="h-100">
        <v-card-item>
            <v-card-title class="text-subtitle-1 font-weight-medium">
                {{ title }}
            </v-card-title>
            <v-card-subtitle
                v-if="subtitle"
                class="text-wrap">
                {{ subtitle }}
            </v-card-subtitle>
            <template #append>
                <v-btn-toggle
                    v-if="!empty"
                    v-model="view"
                    density="compact"
                    variant="outlined"
                    mandatory
                    divided>
                    <v-btn
                        value="chart"
                        icon="mdi-chart-bar"
                        size="small"
                        aria-label="圖表檢視" />
                    <v-btn
                        value="table"
                        icon="mdi-table"
                        size="small"
                        aria-label="表格檢視" />
                </v-btn-toggle>
            </template>
        </v-card-item>
        <v-card-text>
            <p
                v-if="empty"
                class="text-medium-emphasis text-body-2 py-6 text-center">
                這段期間沒有資料
            </p>
            <slot
                v-else-if="view === 'chart'"
                name="chart" />
            <slot
                v-else
                name="table" />
        </v-card-text>
    </v-card>
</template>
