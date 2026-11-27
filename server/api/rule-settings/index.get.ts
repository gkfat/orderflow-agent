import { useDb } from '../../db/client';
import { listRuleSettings } from '../../services/ruleSettings';
import { requireRole } from '../../utils/auth';

export default defineEventHandler(async (event) => {
    await requireRole(event, ['approver'], { requestId: null, action: 'view_rule_settings' });

    return listRuleSettings(useDb());
});
