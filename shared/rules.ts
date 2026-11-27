import type { RuleLevel } from './domain';

export type RuleDefinition = {
    id: string;
    name: string;
    description: string;
    defaultLevel: RuleLevel;
    /** Required to price a quote correctly: cannot be disabled or downgraded */
    locked: boolean;
};

/** Every business rule the engine knows. Settings only override enabled / level of unlocked rules. */
export const RULE_CATALOG: readonly RuleDefinition[] = [
    { id: 'BR-01', name: '料號存在且販售中', description: '料號必須在產品主檔，且仍在販售。', defaultLevel: 'error', locked: true },
    { id: 'BR-02', name: '必須有料號', description: '只有品名描述、沒有料號時，需人工指定。', defaultLevel: 'error', locked: true },
    { id: 'BR-03', name: '最低訂購量', description: '數量不得低於該料號的最低訂購量。', defaultLevel: 'error', locked: false },
    { id: 'BR-04', name: '單筆上限', description: '數量不得超過該料號的單筆上限。', defaultLevel: 'error', locked: false },
    { id: 'BR-05', name: '價格底線', description: '客戶指定單價不得低於牌價 × (1 − 最大折扣)。', defaultLevel: 'error', locked: false },
    { id: 'BR-06', name: '急單', description: '需求交期短於該料號的備貨天數。', defaultLevel: 'warning', locked: false },
    { id: 'BR-07', name: '新客戶', description: '寄件者 Email 不在客戶主檔。', defaultLevel: 'warning', locked: false },
    { id: 'BR-08', name: '幣別', description: '價目表僅有 TWD，其他幣別需人工換算。', defaultLevel: 'error', locked: true },
];

export type RuleSetting = {
    enabled: boolean;
    level: RuleLevel;
};

export function findRule(ruleId: string): RuleDefinition | undefined {
    return RULE_CATALOG.find((rule) => rule.id === ruleId);
}
