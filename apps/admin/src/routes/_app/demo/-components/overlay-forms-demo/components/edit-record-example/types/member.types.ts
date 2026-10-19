export type MemberRole = "viewer" | "editor" | "admin";

// The record the page shows and the dialog edits.
export type Member = { name: string; email: string; role: MemberRole; note: string };

// How the next simulated save ends: accepted, refused on the email field, or with no response.
export type SaveResult = "success" | "fieldError" | "unconfirmed";
