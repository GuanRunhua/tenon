export type EmailMessage = { to: string; subject: string; text: string };

// One function per provider keeps switching providers to one module plus configuration.
export type SendEmail = (message: EmailMessage) => Promise<void>;
