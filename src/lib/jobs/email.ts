import nodemailer from "nodemailer";

/** Sends from your own mailbox. Gmail by default, using an app password. */
export function emailReady() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function mailbox() {
  if (!emailReady()) throw new Error("Email is not set up: add SMTP_USER and SMTP_PASSWORD to .env");
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    // Never send the password unencrypted, except to a test server on this computer.
    requireTLS: port !== 465 && host !== "127.0.0.1",
    // Google shows app passwords in groups of four; the spaces are not part of it.
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD!.replace(/\s/g, "") },
    connectionTimeout: 15_000,
    socketTimeout: 20_000,
  });
}

async function send(to: string, subject: string, lines: string[], page: string, linkText: string, footer: string) {
  const manage = `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}${page}`;
  await mailbox().sendMail({
    from: { name: process.env.ALERT_FROM_NAME || "Fundscope", address: process.env.SMTP_USER! },
    to,
    subject: subject.slice(0, 140),
    text: `${lines.join("\n")}\n\n${linkText}: ${manage}\n${footer}`,
    html: `<ul>${lines.map((l) => `<li>${escape(l)}</li>`).join("")}</ul><p><a href="${escape(manage)}">${linkText}</a></p><p style="color:#666;font-size:12px">${footer}</p>`,
  });
}

export const sendAlertEmail = (to: string, lines: string[]) =>
  send(to, lines.length === 1 ? lines[0] : `${lines.length} of your price alerts`, lines, "/alerts", "Change or stop your alerts", "Prices are for information only and are not investment advice.");

export const sendReminderEmail = (to: string, line: string) =>
  send(to, line, [line], "/ipo", "Change your IPO reminders", "Check the closing time with your broker, as some stop accepting applications earlier.");
