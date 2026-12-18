/** Backward-compatible exports for Module 04; subscription rules live with memberships. */
export {
  getEntitledCreatorIds,
  hasActiveCreatorSubscription,
} from '../subscriptions/subscription-access.service';
export { requireApprovedCreator as requireActiveCreator } from '../subscriptions/subscriptions.service';
