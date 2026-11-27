<script setup lang="ts">
import type { BarRow } from './RankedBars.vue';

defineProps<{
    rows: BarRow[];
    labelHeader: string;
    valueHeader: string;
}>();
</script>

<template>
    <v-table density="compact">
        <thead>
            <tr>
                <th>{{ labelHeader }}</th>
                <th class="text-right">
                    {{ valueHeader }}
                </th>
            </tr>
        </thead>
        <tbody>
            <tr
                v-for="row in rows"
                :key="row.key">
                <td>{{ row.label }}</td>
                <td
                    class="text-right"
                    style="font-variant-numeric: tabular-nums">
                    {{ row.display ?? formatNumber(row.value) }}
                </td>
            </tr>
        </tbody>
    </v-table>
</template>
