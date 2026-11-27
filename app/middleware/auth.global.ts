import type { UserRole } from '../../shared/domain';

declare module '#app' {
    interface PageMeta {
        /** Public pages (landing, login) skip the sign-in check */
        public?: boolean;
        /** Roles allowed on the page; others are sent to the dashboard */
        roles?: UserRole[];
    }
}

export default defineNuxtRouteMiddleware(async (to) => {
    if (to.meta.public) return;

    const { load } = useSession();
    const session = await load();

    if (!session.current) {
        return navigateTo({ path: '/login', query: { redirect: to.fullPath } });
    }

    if (to.meta.roles && !to.meta.roles.includes(session.current.role)) {
        return navigateTo('/dashboard');
    }
});
