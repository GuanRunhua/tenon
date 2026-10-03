export const PERMISSIONS = [] as const;
export type Permission = (typeof PERMISSIONS)[number];
