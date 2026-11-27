<script setup lang="ts">
import type { UserRole } from '../../shared/domain';

definePageMeta({ layout: 'landing', public: true });
useHead({ title: '登入 · Orderflow' });

const ROLE_ORDER: UserRole[] = ['sales', 'approver'];

const route = useRoute();
const { current, users, load, signIn } = useSession();
const submitting = ref(false);
const error = ref<string | null>(null);

await load(true);

// Pre-select the identity already in use, if any
const selected = ref<string | null>(current.value?.id ?? null);

const groups = computed(() => ROLE_ORDER.map((role) => ({
    role,
    users: users.value.filter((user) => user.role === role),
})).filter((group) => group.users.length > 0));

// Only same-site paths are accepted as redirect targets
const redirectTarget = computed(() => {
    const value = route.query.redirect;

    return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/dashboard';
});

async function submit(): Promise<void> {
    if (!selected.value) {
        error.value = '請先選擇登入身分';

        return;
    }

    submitting.value = true;
    error.value = null;

    try {
        await signIn(selected.value);
        await navigateTo(redirectTarget.value);
    } catch (cause) {
        console.error('[login] sign in failed:', cause);
        error.value = errorMessage(cause);
    } finally {
        submitting.value = false;
    }
}
</script>

<template>
    <div class="login">
        <form
            class="login-card"
            novalidate
            @submit.prevent="submit">
            <header class="login-head">
                <span class="login-mark">OF</span>
                <h1 class="login-title of-display">
                    登入 Orderflow
                </h1>
            </header>

            <fieldset class="identity">
                <legend class="of-label">
                    身分
                </legend>
                <div
                    v-for="group in groups"
                    :key="group.role"
                    class="identity-group">
                    <div class="group-name">
                        {{ ROLE_LABEL[group.role] }}
                    </div>
                    <label
                        v-for="user in group.users"
                        :key="user.id"
                        class="option"
                        :class="{ 'is-selected': selected === user.id }">
                        <input
                            v-model="selected"
                            type="radio"
                            name="identity"
                            :value="user.id"
                            class="option-input">
                        <span class="option-icon">
                            <v-icon
                                :icon="ROLE_ICON[user.role]"
                                size="18" />
                        </span>
                        <span class="option-text">
                            <span class="option-name">{{ user.name }}</span>
                            <span
                                v-if="selected === user.id"
                                class="option-desc">{{ ROLE_DESCRIPTION[user.role] }}</span>
                        </span>
                        <span
                            class="option-check"
                            aria-hidden="true" />
                    </label>
                </div>
            </fieldset>

            <p
                v-if="error"
                class="login-error"
                role="alert">
                <v-icon
                    icon="mdi-alert-circle-outline"
                    size="18" />
                {{ error }}
            </p>

            <v-btn
                type="submit"
                color="primary"
                variant="flat"
                size="large"
                block
                :loading="submitting"
                :disabled="selected === null">
                登入
            </v-btn>
        </form>
    </div>
</template>

<style scoped>
.login {
    display: grid;
    place-items: center;
    padding: clamp(32px, 7vw, 80px) 16px;
}

.login-card {
    width: 100%;
    max-width: 440px;
    background: var(--of-sheet);
    border: 1px solid var(--of-rule);
    border-top: 3px solid var(--of-ink);
    border-radius: var(--of-radius);
    padding: 32px clamp(20px, 5vw, 36px) 36px;
    box-shadow: 0 18px 40px -28px rgba(27, 42, 74, 0.45);
}

.login-head {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 28px;
}

.login-mark {
    display: inline-grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1.5px solid var(--of-ink);
    border-radius: 2px;
    font-family: var(--of-font-display);
    font-stretch: 125%;
    font-size: 0.78rem;
    font-weight: 800;
}

.login-title {
    font-size: 1.6rem;
}

.identity {
    border: 0;
    padding: 0;
    margin: 0 0 24px;
}

.identity legend {
    margin-bottom: 12px;
}

.identity-group + .identity-group {
    margin-top: 16px;
}

.group-name {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--of-ink-soft);
    margin-bottom: 6px;
}

.option {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--of-rule);
    border-radius: var(--of-radius);
    cursor: pointer;
    transition: border-color 0.15s, background-color 0.15s;
}

.option + .option {
    margin-top: 6px;
}

.option:hover {
    border-color: var(--of-ink-faint);
}

.option.is-selected {
    border-color: var(--of-ink);
    background: #f5f8fc;
}

/* Native radio stays in the accessibility tree and tab order; the row draws its state */
.option-input {
    position: absolute;
    opacity: 0;
    inset: 0;
    margin: 0;
    cursor: pointer;
}

.option:has(.option-input:focus-visible) {
    outline: 2px solid var(--of-chart);
    outline-offset: 2px;
}

.option-icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--of-paper);
    color: var(--of-ink);
}

.option-text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
    min-width: 0;
    padding-top: 5px;
}

.option-name {
    font-weight: 600;
}

.option-desc {
    font-size: 0.8rem;
    line-height: 1.6;
    color: var(--of-ink-soft);
}

.option-check {
    width: 18px;
    height: 18px;
    margin-top: 7px;
    flex-shrink: 0;
    border: 1.5px solid var(--of-rule);
    border-radius: 50%;
}

.is-selected .option-check {
    border: 5px solid var(--of-ink);
}

.login-error {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 16px;
    font-size: 0.875rem;
    color: #b42318;
}
</style>
