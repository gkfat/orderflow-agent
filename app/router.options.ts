import type { RouterConfig } from '@nuxt/schema';

// Height of the sticky landing header, so anchored sections are not hidden under it
const HEADER_OFFSET = 72;

function prefersReducedMotion(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default {
    scrollBehavior(to, _from, savedPosition) {
        if (savedPosition) return savedPosition;

        if (to.hash) {
            return {
                el: to.hash,
                top: HEADER_OFFSET,
                behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            };
        }

        return { top: 0 };
    },
} satisfies RouterConfig;
