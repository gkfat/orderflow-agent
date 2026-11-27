import {
    and,
    eq,
    sql,
} from 'drizzle-orm';
import type { Database } from '../db/client';
import {
    ruleSettings,
    users,
} from '../db/schema';
import {
    findRule,
    RULE_CATALOG,
} from '../../shared/rules';
import type {
    RuleDefinition,
    RuleSetting,
} from '../../shared/rules';
import type { RuleLevel } from '../../shared/domain';
import type { DbExecutor } from './requestStore';
import { writeAudit } from './requestStore';

export type RuleSettingView = RuleDefinition & RuleSetting & {
    /** 0 = still on the default (no row yet) */
    version: number;
    updatedBy: string | null;
    updatedAt: string | null;
};

/** Overrides currently in effect, for the rule engine. */
export async function loadRuleSettings(db: DbExecutor): Promise<Map<string, RuleSetting>> {
    const rows = await db.select().from(ruleSettings);

    return new Map(rows.map((row) => [row.ruleId, { enabled: row.enabled, level: row.level }]));
}

export async function listRuleSettings(db: Database): Promise<RuleSettingView[]> {
    const rows = await db
        .select({
            ruleId: ruleSettings.ruleId,
            enabled: ruleSettings.enabled,
            level: ruleSettings.level,
            version: ruleSettings.version,
            updatedBy: users.name,
            updatedAt: ruleSettings.updatedAt,
        })
        .from(ruleSettings)
        .leftJoin(users, eq(users.id, ruleSettings.updatedBy));
    const byId = new Map(rows.map((row) => [row.ruleId, row]));

    return RULE_CATALOG.map((rule) => {
        const row = byId.get(rule.id);

        // Locked rules always report their default, whatever is stored
        if (!row || rule.locked) {
            return {
                ...rule, enabled: true, level: rule.defaultLevel, version: row?.version ?? 0, updatedBy: null, updatedAt: null,
            };
        }

        return {
            ...rule,
            enabled: row.enabled,
            level: row.level,
            version: row.version,
            updatedBy: row.updatedBy,
            updatedAt: row.updatedAt.toISOString(),
        };
    });
}

export type UpdateRuleResult = 'updated' | 'unknown_rule' | 'locked' | 'conflict';

/**
 * Changes one rule's enabled / level. Compare-and-set on `expectedVersion` (0 when the rule is still on its default),
 * so two managers editing at once cannot silently overwrite each other. Audited.
 */
export async function updateRuleSetting(
    db: Database,
    managerId: string,
    ruleId: string,
    change: { enabled: boolean; level: RuleLevel; expectedVersion: number },
): Promise<UpdateRuleResult> {
    const rule = findRule(ruleId);

    if (!rule) return 'unknown_rule';
    if (rule.locked) return 'locked';

    return db.transaction(async (tx) => {
        const [before] = await tx.select().from(ruleSettings).where(eq(ruleSettings.ruleId, ruleId));
        const written = change.expectedVersion === 0
            ? await tx.insert(ruleSettings)
                .values({ ruleId, enabled: change.enabled, level: change.level, updatedBy: managerId })
                .onConflictDoNothing({ target: ruleSettings.ruleId })
                .returning({ version: ruleSettings.version })
            : await tx.update(ruleSettings)
                .set({
                    enabled: change.enabled,
                    level: change.level,
                    version: sql`${ruleSettings.version} + 1`,
                    updatedBy: managerId,
                    updatedAt: sql`now()`,
                })
                .where(and(eq(ruleSettings.ruleId, ruleId), eq(ruleSettings.version, change.expectedVersion)))
                .returning({ version: ruleSettings.version });

        if (written.length === 0) return 'conflict';

        await writeAudit(tx, {
            requestId: null,
            actor: { type: 'user', userId: managerId },
            action: 'rule_setting_changed',
            detail: {
                ruleId,
                from: before ? { enabled: before.enabled, level: before.level } : { enabled: true, level: rule.defaultLevel },
                to: { enabled: change.enabled, level: change.level },
            },
        });

        return 'updated';
    });
}
