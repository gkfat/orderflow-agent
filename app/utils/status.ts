import type {
    FailureType,
    RequestStatus,
} from '../../shared/domain';

export const STATUS_LABEL: Record<RequestStatus, string> = {
    received: '已接收',
    extracted: '已擷取',
    validated: '已驗證',
    pending_approval: '待審核',
    approved: '已核准',
    rejected: '已駁回',
    needs_review: '需人工處理',
    failed: '失敗',
};

// Theme colors defined in plugins/vuetify.ts; status colors are reserved for state and always paired with icon + label
export const STATUS_COLOR: Record<RequestStatus, string> = {
    received: 'status-neutral',
    extracted: 'status-neutral',
    validated: 'status-neutral',
    pending_approval: 'status-warning',
    approved: 'status-good',
    rejected: 'status-neutral',
    needs_review: 'status-serious',
    failed: 'status-critical',
};

export const STATUS_ICON: Record<RequestStatus, string> = {
    received: 'mdi-inbox-arrow-down-outline',
    extracted: 'mdi-text-recognition',
    validated: 'mdi-check-decagram-outline',
    pending_approval: 'mdi-clock-outline',
    approved: 'mdi-check-circle-outline',
    rejected: 'mdi-close-circle-outline',
    needs_review: 'mdi-account-alert-outline',
    failed: 'mdi-alert-octagon-outline',
};

/** What the status means and who acts next, shown as guidance on the detail page. */
export const STATUS_GUIDANCE: Record<RequestStatus, { title: string; body: string; actor: string | null }> = {
    received: { title: '處理中', body: '系統正在擷取需求內容。', actor: null },
    extracted: { title: '處理中', body: '已擷取欄位，正在檢查業務規則。', actor: null },
    validated: { title: '處理中', body: '規則檢查通過，正在建立待審核項目。', actor: null },
    pending_approval: { title: '等待主管核准', body: '欄位與業務規則都已通過，確認內容後即可核准並建立正式報價單。', actor: '主管' },
    approved: { title: '已完成', body: '已建立正式報價單，此需求不可再變更。', actor: null },
    rejected: { title: '已駁回', body: '此需求已結案，不會建立報價單。', actor: null },
    needs_review: { title: '需要人工處理', body: '擷取結果或業務規則有問題，請依下方提示修正欄位後重新檢查，或直接駁回。', actor: '負責業務或主管' },
    failed: { title: '處理失敗', body: '外部服務（AI 擷取）暫時無法使用，可稍後重試。', actor: '負責業務或主管' },
};

export const FAILURE_LABEL: Record<FailureType, string> = {
    schema_failure: '格式錯誤（Schema）',
    business_logic_failure: '違反業務規則',
    authorization_failure: '權限不足',
    infrastructure_failure: '外部服務失敗',
};

export const RULE_LABEL: Record<string, string> = {
    'BR-01': '料號不存在或已停售',
    'BR-02': '沒有料號',
    'BR-03': '低於最低訂購量',
    'BR-04': '超過單筆上限',
    'BR-05': '單價低於底線',
    'BR-06': '急單（交期不足）',
    'BR-07': '新客戶',
    'BR-08': '非 TWD 幣別',
};

export const ACTION_LABEL: Record<string, string> = {
    received: '收到需求',
    duplicate_submission_ignored: '重複提交（已忽略）',
    llm_extracted: 'AI 擷取完成',
    llm_extract_failed: 'AI 擷取失敗',
    rules_passed: '業務規則通過',
    rules_failed: '業務規則未通過',
    approval_item_created: '建立待審核項目',
    human_corrected: '人工修正欄位',
    approved: '核准並建立報價單',
    rejected: '駁回',
    manual_retry: '手動重試',
    processing_timed_out: '處理逾時',
    approve_denied: '核准被拒（權限不足）',
    reject_denied: '駁回被拒（權限不足）',
    correct_denied: '修正被拒（權限不足）',
    retry_denied: '重試被拒（權限不足）',
    rule_setting_changed: '變更業務規則',
};

export function formatDateTime(value: string | Date): string {
    return new Intl.DateTimeFormat('zh-TW', {
        timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium',
    }).format(new Date(value));
}

const numberFormat = new Intl.NumberFormat('zh-TW');
const compactFormat = new Intl.NumberFormat('zh-TW', { notation: 'compact', maximumFractionDigits: 1 });

export function formatNumber(value: number): string {
    return numberFormat.format(value);
}

export function formatCompact(value: number): string {
    return Math.abs(value) < 10_000 ? numberFormat.format(Math.round(value)) : compactFormat.format(value);
}

export function formatMoney(value: number, currency = 'TWD'): string {
    // en-US renders TWD as "NT$", which zh-TW shows as a bare "$" indistinguishable from USD
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
}

export function formatPercent(part: number, whole: number): string {
    if (whole === 0) return '—';

    return `${Math.round((part / whole) * 100)}%`;
}

/** Human duration such as "45 秒", "12 分鐘", "3.5 小時", "2 天". */
export function formatDuration(seconds: number): string {
    if (seconds < 60) return `${Math.round(seconds)} 秒`;
    if (seconds < 3600) return `${Math.round(seconds / 60)} 分鐘`;
    if (seconds < 86_400) return `${(seconds / 3600).toFixed(1)} 小時`;

    return `${(seconds / 86_400).toFixed(1)} 天`;
}

export function formatRelative(value: string | Date, now: Date = new Date()): string {
    const seconds = Math.max(0, (now.getTime() - new Date(value).getTime()) / 1000);

    if (seconds < 60) return '剛剛';

    return `${formatDuration(seconds)}前`;
}

function readMessage(data: unknown): string | null {
    if (typeof data !== 'object' || data === null) return null;

    const message = 'statusMessage' in data ? data.statusMessage : ('message' in data ? data.message : null);

    return typeof message === 'string' && message.length > 0 ? message : null;
}

/** Message from an h3 error thrown by $fetch, else a generic fallback. */
export function errorMessage(error: unknown): string {
    const fromData = typeof error === 'object' && error !== null && 'data' in error ? readMessage(error.data) : null;

    if (fromData) return fromData;

    return error instanceof Error ? error.message : '發生未預期的錯誤';
}
