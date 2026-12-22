export const undoKey = (identity: string) => `${identity}:undo-stock`;

export const STORE_SUSPENDED = "Your store is suspended, so stock cannot be changed.";
export const TOO_MANY = "Too many changes at once. Wait a minute, then try again.";

const LOOK = "Here is the latest count. Check it, then save again.";

export const ON_HAND_CHANGED = `On hand changed while you were typing. ${LOOK}`;

export const stockNotices: Record<string, string> = {
  STOCK_CHANGED: ON_HAND_CHANGED,
  STOCK_BELOW_RESERVED: `That would leave fewer than are reserved for shoppers. ${LOOK}`,
  VERSION_CONFLICT: `This product changed somewhere else. ${LOOK}`,
  STORE_NOT_ACTIVE: STORE_SUSPENDED,
  RATE_LIMITED: TOO_MANY,
  VALIDATION_ERROR: "That number was not accepted. Check it and try again.",
};
