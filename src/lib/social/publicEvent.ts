// Events attached to a private group or pack must never be exposed through public links.
export const publicEventVisibility = {
  visibility: 'PUBLIC',
  AND: [
    { OR: [{ groupId: null }, { group: { visibility: 'PUBLIC' } }] },
    { OR: [{ packId: null }, { pack: { visibility: 'PUBLIC' } }] }
  ]
};
