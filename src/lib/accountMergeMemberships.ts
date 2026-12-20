export type MergeMembershipKind = 'dog' | 'conversation' | 'group' | 'event';

export type MergeMembershipConflict = {
  kind: MergeMembershipKind;
  resourceId: string;
  primaryValue: string;
  sourceValue: string;
  label: string;
  reviewable: boolean;
};

export type MergeMembershipDecision = Pick<MergeMembershipConflict,
  'kind' | 'resourceId' | 'primaryValue' | 'sourceValue'> & { value: string };

export function membershipKey(conflict: Pick<MergeMembershipConflict, 'kind' | 'resourceId'>) {
  return `${conflict.kind}:${conflict.resourceId}`;
}
