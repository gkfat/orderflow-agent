export default defineNuxtConfig({
    compatibilityDate: '2025-07-15',
    devtools: { enabled: false },
    modules: ['@nuxt/eslint'],

    app: {
        head: {
            title: 'Orderflow Agent',
            htmlAttrs: { lang: 'zh-TW' },
            link: [
                { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
                { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
                {
                    rel: 'stylesheet',
                    href: 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,500..800&family=JetBrains+Mono:wght@400;600&family=Noto+Sans+TC:wght@400;500;700&display=swap',
                },
            ],
            meta: [
                { name: 'theme-color', content: '#1b2a4a' },
                {
                    name: 'description',
                    content: 'AI Business Operations Agent prototype：報價／採購需求的 LLM 擷取、業務規則、人工核准與 Audit Log。',
                },
            ],
        },
    },

    css: ['vuetify/lib/styles/main.sass', '@mdi/font/css/materialdesignicons.min.css', '~/assets/css/main.css'],

    build: { transpile: ['vuetify'] },

    typescript: { strict: true },

    // Vercel (preset auto-detected there): one extraction can take timeout × (retries + 1) = 180 s in the worst case
    nitro: {
        vercel: { functions: { maxDuration: 180 } },
    },

    /**
     * Private keys are server-only; Nuxt maps NUXT_<KEY> env vars onto them at runtime.
     * DATABASE_URL and OPENAI_API_KEY are read directly by the db / SDK clients.
     */
    runtimeConfig: {
        llmModel: 'gpt-5-mini',
        demoDailyLimit: 20,
        demoGlobalDailyLimit: 200,
    },
});
