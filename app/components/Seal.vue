<script setup lang="ts">
/**
 * Ink seal (印章). Round double-ring stamp with a slightly uneven ink texture.
 * tone: 'seal' (red, approval only) | 'ink' (navy, stage done) | 'alert' (orange, returned) | 'void' (grey, rejected)
 */
const props = withDefaults(defineProps<{
    text: string;
    sub?: string;
    tone?: 'seal' | 'ink' | 'alert' | 'void';
    size?: number;
    tilt?: number;
    animate?: boolean;
    /** Animation delay in ms, for staged sequences */
    delay?: number;
}>(), {
    sub: undefined,
    tone: 'ink',
    size: 56,
    tilt: -8,
    animate: false,
    delay: 0,
});

const TONES = {
    seal: '#c2272d',
    ink: '#2a3f6b',
    alert: '#c9622e',
    void: '#7a879e',
} as const;

// Unique filter id per instance so several seals on a page do not share one texture
const filterId = `seal-ink-${useId()}`;
const color = computed(() => TONES[props.tone]);
// Leave room for the date line when there is one
const fontSize = computed(() => {
    if (props.text.length > 1) return props.sub ? 26 : 31;

    return props.sub ? 36 : 46;
});
</script>

<template>
    <span
        class="seal"
        :class="{ 'seal--animate': animate }"
        :style="{ width: `${size}px`, height: `${size}px`, '--seal-tilt': `${tilt}deg`, animationDelay: `${delay}ms` }"
        role="img"
        :aria-label="sub ? `${text}章 ${sub}` : `${text}章`">
        <svg
            viewBox="0 0 100 100"
            aria-hidden="true">
            <defs>
                <filter :id="filterId">
                    <feTurbulence
                        type="fractalNoise"
                        baseFrequency="0.75"
                        numOctaves="2"
                        seed="7"
                        result="noise" />
                    <feColorMatrix
                        in="noise"
                        type="matrix"
                        values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.85 1.42"
                        result="speckle" />
                    <feComposite
                        in="SourceGraphic"
                        in2="speckle"
                        operator="in" />
                </filter>
            </defs>
            <g
                :filter="`url(#${filterId})`"
                :fill="color"
                :stroke="color">
                <circle
                    cx="50"
                    cy="50"
                    r="45"
                    fill="none"
                    stroke-width="6" />
                <circle
                    cx="50"
                    cy="50"
                    r="37"
                    fill="none"
                    stroke-width="1.6" />
                <text
                    x="50"
                    :y="sub ? 43 : 50"
                    text-anchor="middle"
                    dominant-baseline="central"
                    stroke="none"
                    :font-size="fontSize"
                    font-weight="700"
                    font-family="'Noto Sans TC', sans-serif">{{ text }}</text>
                <text
                    v-if="sub"
                    x="50"
                    y="72"
                    text-anchor="middle"
                    stroke="none"
                    font-size="11"
                    font-family="'JetBrains Mono', monospace">{{ sub }}</text>
            </g>
        </svg>
    </span>
</template>

<style scoped>
.seal {
    display: inline-block;
    flex-shrink: 0;
    transform: rotate(var(--seal-tilt));
}

.seal svg {
    width: 100%;
    height: 100%;
    display: block;
    mix-blend-mode: multiply;
}

/* One firm press: drops in large, lands with a small overshoot */
.seal--animate {
    animation: seal-press 520ms cubic-bezier(0.2, 0.9, 0.25, 1.2) both;
}

@keyframes seal-press {
    0% {
        opacity: 0;
        transform: rotate(var(--seal-tilt)) scale(1.9);
    }

    60% {
        opacity: 1;
        transform: rotate(var(--seal-tilt)) scale(0.94);
    }

    100% {
        opacity: 1;
        transform: rotate(var(--seal-tilt)) scale(1);
    }
}
</style>
