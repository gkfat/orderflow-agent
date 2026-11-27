import type { UserRole } from '../../shared/domain';

export type DemoUser = {
    id: string;
    name: string;
    role: UserRole;
};

type SessionResponse = {
    current: DemoUser | null;
    users: DemoUser[];
};

export const ROLE_LABEL: Record<UserRole, string> = {
    sales: '業務',
    approver: '主管',
};

export const ROLE_DESCRIPTION: Record<UserRole, string> = {
    sales: '只看得到自己負責客戶的需求與報價；可修正需求、管理自己客戶的聯絡資料。',
    approver: '看得到全部需求；核准／駁回報價、新增客戶並指派負責業務。',
};

export const ROLE_ICON: Record<UserRole, string> = {
    sales: 'mdi-briefcase-account-outline',
    approver: 'mdi-shield-account-outline',
};

/** Demo identity shared by middleware, layout and pages. The server re-checks the role on every request. */
export function useSession() {
    const state = useState<SessionResponse | null>('session', () => null);
    // Forwards the browser cookie during SSR; plain $fetch on the client
    const request = useRequestFetch();

    async function load(force = false): Promise<SessionResponse> {
        if (state.value && !force) return state.value;

        state.value = await request<SessionResponse>('/api/session');

        return state.value;
    }

    async function signIn(userId: string): Promise<void> {
        await $fetch('/api/session', { method: 'POST', body: { userId } });
        await load(true);
    }

    async function signOut(): Promise<void> {
        await $fetch('/api/session', { method: 'DELETE' });
        await load(true);
    }

    const current = computed(() => state.value?.current ?? null);
    const users = computed(() => state.value?.users ?? []);

    function can(...roles: UserRole[]): boolean {
        return current.value !== null && roles.includes(current.value.role);
    }

    return { current, users, load, signIn, signOut, can };
}
