<script setup lang="ts">
/** 簽核欄: one box per stage, stamped when the stage is done. Mirrors the approval grid on paper quote forms. */
export type SlipStage = {
    key: string;
    label: string;
    state: 'done' | 'current' | 'blocked' | 'todo';
    seal?: { text: string; tone: 'seal' | 'ink' | 'alert' | 'void'; sub?: string };
    note?: string;
    animate?: boolean;
    delay?: number;
};

defineProps<{ stages: SlipStage[]; caption?: string; compact?: boolean }>();

const STATE_TEXT: Record<SlipStage['state'], string> = {
    done: '已完成',
    current: '處理中',
    blocked: '退回',
    todo: '待簽',
};
</script>

<template>
    <figure
        class="slip"
        :class="{ 'slip--compact': compact }">
        <figcaption
            v-if="caption"
            class="slip-caption of-label">
            {{ caption }}
        </figcaption>
        <ol class="slip-grid">
            <li
                v-for="stage in stages"
                :key="stage.key"
                class="slip-box"
                :class="`is-${stage.state}`"
                :aria-current="stage.state === 'current' || stage.state === 'blocked' ? 'step' : undefined">
                <div class="slip-head">
                    {{ stage.label }}
                </div>
                <div class="slip-body">
                    <Seal
                        v-if="stage.seal"
                        :text="stage.seal.text"
                        :sub="stage.seal.sub"
                        :tone="stage.seal.tone"
                        :size="compact ? 46 : 58"
                        :tilt="stage.key.length % 2 === 0 ? -9 : 6"
                        :animate="stage.animate"
                        :delay="stage.delay" />
                    <span
                        v-else
                        class="slip-state">{{ STATE_TEXT[stage.state] }}</span>
                </div>
                <div
                    v-if="stage.note"
                    class="slip-note of-mono">
                    {{ stage.note }}
                </div>
                <span class="sr-only">{{ STATE_TEXT[stage.state] }}</span>
            </li>
        </ol>
    </figure>
</template>

<style scoped>
.slip {
    margin: 0;
}

.slip-caption {
    margin-bottom: 8px;
}

.slip-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(68px, 1fr));
    border: 1.5px solid var(--of-ink);
    border-radius: 2px;
    background: var(--of-sheet);
}

.slip-box {
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--of-rule);
    min-width: 0;
}

.slip-box:last-child {
    border-right: 0;
}

.slip-head {
    padding: 6px 4px;
    text-align: center;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--of-ink);
    border-bottom: 1px solid var(--of-rule);
    background: #f7f9fc;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.slip-body {
    height: 78px;
    display: grid;
    place-items: center;
}

.slip--compact .slip-body {
    height: 60px;
}

.slip-state {
    font-size: 0.75rem;
    color: var(--of-ink-faint);
    letter-spacing: 0.1em;
}

.is-current .slip-body {
    background: repeating-linear-gradient(-45deg, transparent 0 6px, rgba(47, 93, 158, 0.06) 6px 12px);
}

.is-current .slip-state {
    color: var(--of-chart);
    font-weight: 600;
}

.slip-note {
    padding: 0 4px 6px;
    text-align: center;
    font-size: 0.68rem;
    color: var(--of-ink-faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
}
</style>
