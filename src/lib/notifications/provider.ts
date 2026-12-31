import "server-only";

import { getServerEnv } from "@/lib/config/env.server";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface SmsMessage {
  to: string;
  body: string;
}

export interface DeliveryResult {
  channel: "email" | "sms";
  provider: string;
  status: "sent" | "skipped" | "failed";
  detail?: string;
}

export interface EmailProviderAdapter {
  readonly name: string;
  send(message: EmailMessage): Promise<DeliveryResult>;
}

export interface SmsProviderAdapter {
  readonly name: string;
  send(message: SmsMessage): Promise<DeliveryResult>;
}

class NoopEmailProvider implements EmailProviderAdapter {
  readonly name = "none";
  async send(): Promise<DeliveryResult> {
    return {
      channel: "email",
      provider: this.name,
      status: "skipped",
      detail: "EMAIL_PROVIDER is set to none",
    };
  }
}

class ResendEmailProvider implements EmailProviderAdapter {
  readonly name = "resend";
  constructor(
    private readonly apiKey: string,
    private readonly fromAddress: string,
  ) {}

  async send(message: EmailMessage): Promise<DeliveryResult> {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      });

      if (!res.ok) {
        return {
          channel: "email",
          provider: this.name,
          status: "failed",
          detail: `HTTP ${res.status}`,
        };
      }

      return { channel: "email", provider: this.name, status: "sent" };
    } catch (error) {
      return {
        channel: "email",
        provider: this.name,
        status: "failed",
        detail: error instanceof Error ? error.message : "Network error",
      };
    }
  }
}

class NoopSmsProvider implements SmsProviderAdapter {
  readonly name = "none";
  async send(): Promise<DeliveryResult> {
    return {
      channel: "sms",
      provider: this.name,
      status: "skipped",
      detail: "SMS_PROVIDER is set to none",
    };
  }
}

class SslWirelessSmsProvider implements SmsProviderAdapter {
  readonly name = "sslwireless";
  constructor(
    private readonly apiKey: string,
    private readonly senderId: string,
  ) {}

  async send(message: SmsMessage): Promise<DeliveryResult> {
    try {
      const res = await fetch("https://smsplus.sslwireless.com/api/v3/send-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_token: this.apiKey,
          sid: this.senderId,
          msisdn: message.to.replace(/^\+/, ""),
          sms: message.body.slice(0, 160),
          csms_id: `TRF${Date.now()}`,
        }),
      });

      if (!res.ok) {
        return {
          channel: "sms",
          provider: this.name,
          status: "failed",
          detail: `HTTP ${res.status}`,
        };
      }

      return { channel: "sms", provider: this.name, status: "sent" };
    } catch (error) {
      return {
        channel: "sms",
        provider: this.name,
        status: "failed",
        detail: error instanceof Error ? error.message : "Network error",
      };
    }
  }
}

export function getEmailProvider(): EmailProviderAdapter {
  const env = getServerEnv();
  if (env.EMAIL_PROVIDER === "resend" && env.EMAIL_API_KEY && env.EMAIL_FROM) {
    return new ResendEmailProvider(env.EMAIL_API_KEY, env.EMAIL_FROM);
  }
  return new NoopEmailProvider();
}

export function getSmsProvider(): SmsProviderAdapter {
  const env = getServerEnv();
  if (
    env.SMS_PROVIDER === "sslwireless" &&
    env.SMS_API_KEY &&
    env.SMS_SENDER_ID
  ) {
    return new SslWirelessSmsProvider(env.SMS_API_KEY, env.SMS_SENDER_ID);
  }
  return new NoopSmsProvider();
}

/**
 * Dispatches optional external notification channels (email/SMS) using the
 * configured provider adapters. Never throws on external transport failure
 * so core booking/database state remains reliable.
 */
export async function dispatchExternalNotification(params: {
  email?: string | null;
  phone?: string | null;
  subject: string;
  body: string;
}): Promise<DeliveryResult[]> {
  const results: DeliveryResult[] = [];

  if (params.email) {
    const emailProvider = getEmailProvider();
    results.push(
      await emailProvider.send({
        to: params.email,
        subject: params.subject,
        text: params.body,
      }),
    );
  }

  if (params.phone) {
    const smsProvider = getSmsProvider();
    results.push(
      await smsProvider.send({
        to: params.phone,
        body: `${params.subject}: ${params.body}`,
      }),
    );
  }

  return results;
}
