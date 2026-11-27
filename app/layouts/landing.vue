<template>
    <div class="landing-shell">
        <header class="landing-header">
            <NuxtLink
                to="/"
                class="brand">
                <span class="brand-mark">OF</span>
                <span class="brand-word">Orderflow</span>
            </NuxtLink>
            <nav
                class="landing-nav"
                aria-label="主要">
                <NuxtLink
                    to="/#how-it-works"
                    class="nav-link d-none d-sm-inline">
                    運作方式
                </NuxtLink>
                <v-btn
                    to="/login"
                    color="primary"
                    variant="flat">
                    進入系統
                </v-btn>
            </nav>
        </header>
        <main>
            <slot />
        </main>
        <footer class="landing-footer">
            <span class="brand-word small">Orderflow</span>
            <span>Prototype / Personal Project。所有公司、客戶與產品皆為模擬資料。</span>
        </footer>
    </div>
</template>

<style scoped>
.landing-shell {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--of-paper);
}

.landing-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px clamp(16px, 4vw, 56px);
    background: rgba(238, 242, 247, 0.92);
    backdrop-filter: blur(6px);
    border-bottom: 1px solid var(--of-rule);
    position: sticky;
    top: 0;
    z-index: 10;
}

.brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--of-ink);
    text-decoration: none;
}

.brand-mark {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 1.5px solid currentcolor;
    border-radius: 2px;
    font-family: var(--of-font-display);
    font-stretch: 125%;
    font-size: 0.72rem;
    font-weight: 800;
}

.brand-word {
    font-family: var(--of-font-display);
    font-stretch: 125%;
    font-weight: 700;
    font-size: 1.15rem;
    letter-spacing: -0.01em;
}

.brand-word.small {
    font-size: 0.85rem;
}

.landing-nav {
    display: flex;
    align-items: center;
    gap: 24px;
}

.nav-link {
    color: var(--of-ink);
    text-decoration: none;
    font-weight: 500;
}

.nav-link:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
}

main {
    flex: 1;
}

.landing-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px 16px;
    padding: 28px clamp(16px, 4vw, 56px);
    border-top: 1px solid var(--of-rule);
    color: var(--of-ink-soft);
    font-size: 0.8rem;
}
</style>
