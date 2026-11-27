<script setup lang="ts">
import type { RequestStatus } from '../../shared/domain';

withDefaults(defineProps<{ status: RequestStatus; size?: 'x-small' | 'small' | 'default' }>(), { size: 'small' });
</script>

<template>
    <v-chip
        :color="STATUS_COLOR[status]"
        :prepend-icon="STATUS_ICON[status]"
        :size="size"
        variant="flat"
        label>
        {{ STATUS_LABEL[status] }}
    </v-chip>
</template>
