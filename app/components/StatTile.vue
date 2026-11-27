<script setup lang="ts">
defineProps<{
    label: string;
    value: string;
    caption?: string;
    icon?: string;
    to?: string;
}>();
</script>

<template>
    <v-card
        class="stat-tile h-100"
        :to="to">
        <v-card-text>
            <div class="d-flex align-center ga-2 text-medium-emphasis text-body-2">
                <v-icon
                    v-if="icon"
                    :icon="icon"
                    size="18" />
                <span>{{ label }}</span>
            </div>
            <div class="stat-value">
                {{ value }}
            </div>
            <div
                v-if="caption"
                class="text-caption text-medium-emphasis">
                {{ caption }}
            </div>
        </v-card-text>
    </v-card>
</template>

<style scoped>
.stat-value {
    font-family: var(--of-font-display);
    font-stretch: 112%;
    font-size: 1.75rem;
    font-weight: 700;
    line-height: 1.3;
    margin-top: 4px;
}
</style>
