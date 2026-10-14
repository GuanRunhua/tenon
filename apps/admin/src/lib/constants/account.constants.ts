// Locale, preference and profile writes each return the complete account; serialize them to keep
// cache snapshots in write order.
export const ACCOUNT_MUTATION_SCOPE = { id: "account" };
