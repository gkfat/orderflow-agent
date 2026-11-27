import withNuxt from './.nuxt/eslint.config.mjs';

export default withNuxt(
    {
        files: ['**/*.{js,mjs,ts,vue}'],
        rules: {
            indent: ['error', 4],
            quotes: ['error', 'single'],
            semi: ['error', 'always'],
            'comma-dangle': ['error', 'always-multiline'],
            'no-multiple-empty-lines': ['error', { max: 1 }],
            'object-curly-spacing': ['error', 'always'],
            '@typescript-eslint/no-explicit-any': 'error',
            'vue/html-indent': ['error', 4],
            'vue/multi-word-component-names': 'off',
            'vue/max-attributes-per-line': ['error', { singleline: { max: 2 }, multiline: { max: 1 } }],
        },
    },
    {
        ignores: ['server/db/migrations/**', 'eval/runs/**'],
    },
);
