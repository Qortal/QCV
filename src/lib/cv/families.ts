/** Qortal's transaction types in a few families, as a CV names them. */

export type Family =
  | 'publishing'
  | 'payments'
  | 'trading'
  | 'groups'
  | 'names'
  | 'minting'
  | 'messages'
  | 'polls'
  | 'other';

export const FAMILY_LABEL: Readonly<Record<Family, string>> = {
  publishing: 'Publishing',
  payments: 'Payments',
  trading: 'Trading',
  groups: 'Groups',
  names: 'Names',
  minting: 'Minting',
  messages: 'Messages',
  polls: 'Polls',
  other: 'Other',
};

const TYPES: Readonly<Record<string, Family>> = {
  ARBITRARY: 'publishing',
  PAYMENT: 'payments',
  MULTI_PAYMENT: 'payments',
  TRANSFER_ASSET: 'payments',
  AIRDROP: 'payments',
  DEPLOY_AT: 'trading',
  AT: 'trading',
  ISSUE_ASSET: 'trading',
  UPDATE_ASSET: 'trading',
  CREATE_ASSET_ORDER: 'trading',
  CANCEL_ASSET_ORDER: 'trading',
  REGISTER_NAME: 'names',
  UPDATE_NAME: 'names',
  SELL_NAME: 'names',
  CANCEL_SELL_NAME: 'names',
  BUY_NAME: 'names',
  REWARD_SHARE: 'minting',
  TRANSFER_PRIVS: 'minting',
  MESSAGE: 'messages',
  CHAT: 'messages',
  CREATE_POLL: 'polls',
  VOTE_ON_POLL: 'polls',
};

/** The family of a transaction type; every group type is named with GROUP. */
export function familyOf(type: string): Family {
  return TYPES[type] ?? (type.includes('GROUP') ? 'groups' : 'other');
}
