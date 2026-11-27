<script setup lang="ts">
const props = defineProps<{
    rows: { day: string; total: number }[];
    unit: string;
}>();

// Clean axis maximum: 1, 2, 5 × 10^n
function niceMax(value: number): number {
    if (value <= 1) return 1;

    const magnitude = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 5, 10].find((candidate) => candidate * magnitude >= value) ?? 10;

    return step * magnitude;
}

const max = computed(() => niceMax(Math.max(...props.rows.map((row) => row.total), 0)));
// Mid tick only when it is a whole count; a rounded 2.5 would mislabel the gridline
const ticks = computed(() => (Number.isInteger(max.value / 2) ? [max.value, max.value / 2, 0] : [max.value, 0]));

function shortDay(day: string): string {
    const [, month, date] = day.split('-');

    return `${Number(month)}/${Number(date)}`;
}

// Label first, middle and last day only
const labelIndexes = computed(() => new Set([0, Math.floor((props.rows.length - 1) / 2), props.rows.length - 1]));
</script>

<template>
    <div class="daily">
        <div class="axis-y text-caption">
            <span
                v-for="tick in ticks"
                :key="tick">{{ formatCompact(tick) }}</span>
        </div>
        <div class="plot">
            <div class="grid">
                <span
                    v-for="tick in ticks"
                    :key="tick"
                    class="gridline" />
            </div>
            <div class="columns">
                <v-tooltip
                    v-for="row in rows"
                    :key="row.day"
                    :text="`${row.day}：${formatNumber(row.total)} ${unit}`"
                    location="top">
                    <template #activator="{ props: activator }">
                        <span
                            v-bind="activator"
                            class="hit"
                            tabindex="0"
                            :aria-label="`${row.day} ${row.total} ${unit}`">
                            <span
                                class="column"
                                :style="{ height: `${(row.total / max) * 100}%` }" />
                        </span>
                    </template>
                </v-tooltip>
            </div>
            <div class="axis-x text-caption">
                <span
                    v-for="(row, index) in rows"
                    :key="row.day"
                    class="x-label">{{ labelIndexes.has(index) ? shortDay(row.day) : '' }}</span>
            </div>
        </div>
    </div>
</template>

<style scoped>
.daily {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px;
}

.axis-y {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 160px;
    color: #666;
    text-align: right;
    font-variant-numeric: tabular-nums;
    transform: translateY(-0.5em);
}

.plot {
    position: relative;
    min-width: 0;
}

.grid {
    position: absolute;
    inset: 0 0 auto;
    height: 160px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    pointer-events: none;
}

.gridline {
    height: 1px;
    background: #e7e7e7;
}

.gridline:last-child {
    background: #c2c2c2;
}

.columns {
    position: relative;
    height: 160px;
    display: flex;
    align-items: flex-end;
    gap: 2px;
}

.hit {
    flex: 1;
    height: 100%;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    outline: none;
}

.column {
    display: block;
    width: 100%;
    max-width: 24px;
    min-height: 0;
    background: var(--of-chart);
    border-radius: 4px 4px 0 0;
}

.hit:hover .column,
.hit:focus-visible .column {
    background: var(--of-chart-hover);
}

.axis-x {
    display: flex;
    gap: 2px;
    color: #666;
    margin-top: 4px;
}

.x-label {
    flex: 1;
    text-align: center;
    white-space: nowrap;
    overflow: visible;
}

.x-label:first-child {
    text-align: left;
}

.x-label:last-child {
    text-align: right;
}
</style>
