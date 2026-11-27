<script setup lang="ts">
export type BarRow = {
    key: string;
    label: string;
    value: number;
    display?: string;
};

const props = defineProps<{ rows: BarRow[] }>();

const max = computed(() => Math.max(1, ...props.rows.map((row) => row.value)));

function width(value: number): string {
    return `${(value / max.value) * 100}%`;
}
</script>

<template>
    <ul class="ranked-bars">
        <li
            v-for="row in rows"
            :key="row.key"
            class="ranked-row">
            <span class="ranked-label text-body-2">{{ row.label }}</span>
            <span class="ranked-track">
                <v-tooltip
                    :text="`${row.label}：${row.display ?? formatNumber(row.value)}`"
                    location="top">
                    <template #activator="{ props: activator }">
                        <span
                            v-bind="activator"
                            class="ranked-bar"
                            tabindex="0"
                            :aria-label="`${row.label} ${row.display ?? formatNumber(row.value)}`"
                            :style="{ width: width(row.value) }" />
                    </template>
                </v-tooltip>
                <span class="ranked-value text-body-2">{{ row.display ?? formatNumber(row.value) }}</span>
            </span>
        </li>
    </ul>
</template>

<style scoped>
.ranked-bars {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 10px;
}

.ranked-row {
    display: grid;
    grid-template-columns: minmax(96px, 38%) 1fr;
    align-items: center;
    gap: 12px;
}

/* Narrow screens: bar drops under its name */
@media (max-width: 480px) {
    .ranked-row {
        grid-template-columns: 1fr;
        gap: 4px;
    }
}

.ranked-label {
    color: #191919;
}

.ranked-track {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.ranked-bar {
    display: block;
    height: 14px;
    min-width: 2px;
    background: var(--of-chart);
    /* Square at the baseline, 4px rounded data end */
    border-radius: 0 4px 4px 0;
    flex-shrink: 1;
    cursor: default;
}

.ranked-bar:hover,
.ranked-bar:focus-visible {
    background: var(--of-chart-hover);
    outline: none;
}

.ranked-value {
    color: #191919;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}
</style>
