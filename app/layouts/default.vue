<script setup lang="ts">
import { useDisplay } from 'vuetify';
import type {
    RequestStatus,
    UserRole,
} from '../../shared/domain';

type NavItem = {
    title: string;
    icon: string;
    to: string;
    exact?: boolean;
    badge?: RequestStatus;
    roles?: UserRole[];
};

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
    {
        title: '工作',
        items: [
            { title: '總覽', icon: 'mdi-view-dashboard-outline', to: '/dashboard', roles: ['sales', 'approver'] },
            { title: '待審核', icon: 'mdi-clock-outline', to: '/requests?status=pending_approval', badge: 'pending_approval', roles: ['sales', 'approver'] },
            { title: '需人工處理', icon: 'mdi-account-alert-outline', to: '/requests?status=needs_review', badge: 'needs_review', roles: ['sales', 'approver'] },
            { title: '全部需求', icon: 'mdi-format-list-bulleted', to: '/requests', exact: true, roles: ['sales', 'approver'] },
            { title: '報價單', icon: 'mdi-file-document-check-outline', to: '/quotes', roles: ['sales', 'approver'] },
        ],
    },
    {
        title: '客戶',
        items: [
            { title: '我的客戶', icon: 'mdi-account-group-outline', to: '/customers', roles: ['sales'] },
            { title: '客戶管理', icon: 'mdi-account-group-outline', to: '/customers', roles: ['approver'] },
        ],
    },
    {
        title: '設定',
        items: [
            { title: '業務規則', icon: 'mdi-tune-variant', to: '/rules', roles: ['approver'] },
        ],
    },
    {
        title: '操作',
        items: [
            { title: '提交需求', icon: 'mdi-email-plus-outline', to: '/requests/new' },
        ],
    },
];

const route = useRoute();
const { mdAndUp } = useDisplay();
const { current, users, signIn, signOut, can } = useSession();
const drawer = ref(true);
const switching = ref(false);
const switchError = ref<string | null>(null);

// Scoped server-side: sales count only their own customers
const { data: counts } = await useFetch<Record<RequestStatus, number>>('/api/requests/counts', { key: 'request-counts' });

const visibleGroups = computed(() => NAV_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.roles || can(...item.roles)) }))
    .filter((group) => group.items.length > 0));

const otherUsers = computed(() => users.value.filter((user) => user.id !== current.value?.id));

// Query-aware active state: "/requests?status=x" must not light up "/requests"
function isActive(item: NavItem): boolean {
    const [path, query] = item.to.split('?');
    const status = new URLSearchParams(query ?? '').get('status');

    if (route.path !== path) return false;
    if (status) return route.query.status === status;

    return item.exact ? route.query.status === undefined : true;
}

async function switchTo(userId: string): Promise<void> {
    switching.value = true;
    switchError.value = null;

    try {
        await signIn(userId);
        // Every page's data depends on who is viewing: start fresh from the dashboard
        await navigateTo('/dashboard');
        await refreshNuxtData();
    } catch (cause) {
        console.error('[layout] switch identity failed:', cause);
        switchError.value = errorMessage(cause);
    } finally {
        switching.value = false;
    }
}

async function logout(): Promise<void> {
    try {
        await signOut();
        await navigateTo('/login');
    } catch (cause) {
        console.error('[layout] sign out failed:', cause);
        switchError.value = errorMessage(cause);
    }
}

watch(() => route.fullPath, () => {
    if (!mdAndUp.value) drawer.value = false;
});

// Growing to desktop width always brings the drawer back
watch(mdAndUp, (desktop) => {
    if (desktop) drawer.value = true;
});
</script>

<template>
    <v-layout>
        <v-navigation-drawer
            v-model="drawer"
            :permanent="mdAndUp"
            :temporary="!mdAndUp"
            color="primary"
            class="of-drawer"
            width="256">
            <div class="brand-block">
                <NuxtLink
                    to="/"
                    class="brand">
                    <span class="brand-mark">OF</span>
                    <span class="brand-word">Orderflow</span>
                </NuxtLink>
                <div class="brand-sub">
                    信件轉報價單 · Demo
                </div>
            </div>
            <v-divider />
            <v-list
                nav
                density="comfortable">
                <template
                    v-for="group in visibleGroups"
                    :key="group.title">
                    <v-list-subheader>{{ group.title }}</v-list-subheader>
                    <v-list-item
                        v-for="item in group.items"
                        :key="`${item.title}-${item.to}`"
                        :to="item.to"
                        :prepend-icon="item.icon"
                        :title="item.title"
                        :active="isActive(item)"
                        class="nav-item"
                        rounded="sm">
                        <template
                            v-if="item.badge && counts && counts[item.badge] > 0"
                            #append>
                            <v-badge
                                :content="counts[item.badge]"
                                :color="STATUS_COLOR[item.badge]"
                                inline />
                        </template>
                    </v-list-item>
                </template>
            </v-list>

            <template #append>
                <v-divider />
                <div
                    v-if="current"
                    class="pa-3">
                    <div class="brand-sub mb-2 px-1">
                        目前身分
                    </div>
                    <v-menu location="top start">
                        <template #activator="{ props: menu }">
                            <v-btn
                                v-bind="menu"
                                variant="tonal"
                                block
                                height="56"
                                class="identity"
                                :loading="switching">
                                <v-avatar
                                    color="white"
                                    size="32"
                                    class="mr-3">
                                    <v-icon
                                        :icon="ROLE_ICON[current.role]"
                                        size="18" />
                                </v-avatar>
                                <span class="identity-text">
                                    <span class="identity-name">{{ current.name }}</span>
                                    <span class="text-caption identity-role">{{ ROLE_LABEL[current.role] }}</span>
                                </span>
                                <v-spacer />
                                <v-icon
                                    icon="mdi-swap-vertical"
                                    size="18" />
                            </v-btn>
                        </template>
                        <v-list
                            density="comfortable"
                            min-width="240">
                            <v-list-subheader>切換身分</v-list-subheader>
                            <v-list-item
                                v-for="user in otherUsers"
                                :key="user.id"
                                :prepend-icon="ROLE_ICON[user.role]"
                                :title="user.name"
                                :subtitle="ROLE_LABEL[user.role]"
                                @click="switchTo(user.id)" />
                            <v-divider class="my-1" />
                            <v-list-item
                                prepend-icon="mdi-logout"
                                title="登出"
                                @click="logout" />
                        </v-list>
                    </v-menu>
                    <div
                        v-if="switchError"
                        class="text-caption text-error mt-1">
                        {{ switchError }}
                    </div>
                </div>
            </template>
        </v-navigation-drawer>

        <v-app-bar
            v-if="!mdAndUp"
            flat
            border="b"
            color="surface"
            density="comfortable">
            <v-app-bar-nav-icon
                aria-label="開啟選單"
                @click="drawer = !drawer" />
            <v-app-bar-title class="text-body-1 font-weight-medium">
                Orderflow Agent
            </v-app-bar-title>
            <v-chip
                v-if="current"
                size="small"
                class="mr-3"
                :prepend-icon="ROLE_ICON[current.role]">
                {{ ROLE_LABEL[current.role] }}
            </v-chip>
        </v-app-bar>

        <v-main class="bg-background">
            <v-container
                class="py-6 px-4 px-md-8"
                max-width="1280">
                <slot />
            </v-container>
        </v-main>
    </v-layout>
</template>

<style scoped>
.brand-block {
    padding: 22px 16px 18px;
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

.brand-sub {
    margin-top: 6px;
    font-size: 0.75rem;
    opacity: 0.6;
}

/* Nested in v-layout, Vuetify positions the drawer absolutely; pin it to the viewport so it never scrolls with the page */
.of-drawer {
    position: fixed !important;
    top: 0 !important;
    height: 100vh !important;
    height: 100dvh !important;
}

.of-drawer :deep(.v-list-subheader) {
    color: rgba(255, 255, 255, 0.5);
    font-size: 0.7rem;
    letter-spacing: 0.14em;
}

.of-drawer :deep(.nav-item) {
    color: rgba(255, 255, 255, 0.82);
}

.of-drawer :deep(.nav-item.v-list-item--active) {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
    box-shadow: inset 3px 0 0 var(--of-paper);
}

.of-drawer :deep(.nav-item.v-list-item--active > .v-list-item__overlay) {
    opacity: 0;
}

.of-drawer :deep(.v-divider) {
    border-color: rgba(255, 255, 255, 0.14);
    opacity: 1;
}

.identity-role {
    opacity: 0.65;
}

.brand {
    display: flex;
    align-items: center;
    gap: 8px;
    color: inherit;
    font-weight: 600;
    font-size: 1.05rem;
    text-decoration: none;
}

.identity {
    color: #fff;
    background: rgba(255, 255, 255, 0.08);
    justify-content: flex-start;
    text-transform: none;
    letter-spacing: normal;
}

.identity-text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-width: 0;
}

.identity-name {
    font-weight: 500;
    max-width: 130px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
