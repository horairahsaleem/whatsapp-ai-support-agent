import crypto from "node:crypto";

export function signBody(rawBody: Buffer | string, secret: string): string {
  const digest = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return `sha256=${digest}`;
}

export function verifySignature(
  rawBody: Buffer,
  header: string | undefined,
  secret: string,
): boolean {
  if (!header || !header.startsWith("sha256=")) {
    return false;
  }

  const expected = Buffer.from(signBody(rawBody, secret));
  const received = Buffer.from(header);
  if (expected.length !== received.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, received);
}
