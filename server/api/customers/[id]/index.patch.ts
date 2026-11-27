import { z } from 'zod/v4';
import { useDb } from '../../../db/client';
import { updateContact } from '../../../services/customers';
import { requireRole } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';

const optionalText = (max: number) => z.string().trim().max(max).transform((value) => (value === '' ? null : value)).nullable();

const BodySchema = z.object({
    contactName: optionalText(100),
    phone: optionalText(50),
    notes: optionalText(2000),
});

export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);
    const body = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const user = await requireRole(event, ['sales', 'approver'], { requestId: null, action: 'update_customer' });

    // Out of scope (another rep's customer) looks the same as missing
    if (!(await updateContact(useDb(), user, id, body))) {
        throw createError({ statusCode: 404, statusMessage: 'Customer not found' });
    }

    return { ok: true };
});
