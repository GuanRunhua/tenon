export type IdempotencyRequest = {
  actorId: string;
  procedure: string;
  key: string;
  fingerprint: string;
};
