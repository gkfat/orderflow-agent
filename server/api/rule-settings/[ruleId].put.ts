import { z } from 'zod/v4';
import { useDb } from '../../db/client';
import { updateRuleSetting } from '../../services/ruleSettings';
import { requireRole } from '../../utils/auth';

const ParamSchema = z.string().regex(/^BR-\d{2}$/);

const BodySchema = z.object({
    enabled: z.boolean(),
    level: z.enum(['error', 'warning']),
    // Version the manager saw; 0 when the rule was still on its default
    expectedVersion: z.number().int().min(0),
});

export default defineEventHandler(async (event) => {
    const parsedId = ParamSchema.safeParse(getRouterParam(event, 'ruleId'));

    if (!parsedId.success) throw createError({ statusCode: 400, statusMessage: 'Invalid rule id' });

    const body = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const user = await requireRole(event, ['approver'], { requestId: null, action: 'change_rule_setting' });
    const result = await updateRuleSetting(useDb(), user.id, parsedId.data, body);

    if (result === 'unknown_rule') throw createError({ statusCode: 404, statusMessage: 'Rule not found' });
    if (result === 'locked') throw createError({ statusCode: 400, statusMessage: 'This rule is required for pricing and cannot be changed' });
    if (result === 'conflict') throw createError({ statusCode: 409, statusMessage: 'Someone else changed this rule; reload and try again' });

    return { ok: true };
});
