import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';
import {
    aliases,
    mdi,
} from 'vuetify/iconsets/mdi';

export default defineNuxtPlugin((nuxtApp) => {
    const vuetify = createVuetify({
        // Render the first paint as desktop; the client corrects it on hydration
        ssr: { clientWidth: 1280, clientHeight: 800 },
        // One breakpoint for "mobile" everywhere (drawer behaviour and layout agree): below md
        display: { mobileBreakpoint: 'md' },
        components,
        directives,
        icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
        theme: {
            defaultTheme: 'light',
            themes: {
                light: {
                    colors: {
                        primary: '#1b2a4a',
                        secondary: '#4b5a76',
                        surface: '#ffffff',
                        background: '#eef2f7',
                        'on-background': '#1b2a4a',
                        'on-surface': '#1b2a4a',
                        seal: '#c2272d',
                        // Reserved status palette (dataviz reference); never reused as a chart series
                        'status-good': '#0aac23',
                        'status-warning': '#fbb315',
                        'status-serious': '#f18a59',
                        'status-critical': '#dc3c3d',
                        'status-neutral': '#8a94a0',
                    },
                },
            },
        },
        defaults: {
            VCard: { variant: 'outlined' },
            VBtn: { rounded: 'sm', class: 'text-none', style: 'letter-spacing: 0' },
            VChip: { rounded: 'sm' },
            VTextField: { variant: 'outlined', density: 'comfortable' },
            VTextarea: { variant: 'outlined' },
            VSelect: { variant: 'outlined', density: 'comfortable' },
        },
    });

    nuxtApp.vueApp.use(vuetify);
});
