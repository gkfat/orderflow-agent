import type { RequestStatus } from './domain';

/** Allowed transitions; see docs/domain.md §3. Terminal states have no outgoing edges. */
const TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
    received: ['extracted', 'needs_review', 'failed'],
    extracted: ['validated', 'needs_review'],
    validated: ['pending_approval'],
    needs_review: ['validated', 'rejected'],
    pending_approval: ['approved', 'rejected'],
    failed: ['received'],
    approved: [],
    rejected: [],
};

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
    return TRANSITIONS[from].includes(to);
}

export function isTerminal(status: RequestStatus): boolean {
    return TRANSITIONS[status].length === 0;
}
