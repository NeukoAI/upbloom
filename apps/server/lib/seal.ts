import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { UserId } from "@upbloom/contract";

export interface Sealer {
  readonly seal: (plain: string) => string;
  readonly open: (sealed: string) => string;
  readonly channelToken: (userId: UserId) => string;
  readonly userOfChannelToken: (token: string) => UserId | undefined;
}

/** AES-256-GCM for stored refresh tokens, and an HMAC that binds a Google channel to its user. */
export const createSealer = (key: Buffer): Sealer => {
  const mac = (text: string) => createHmac("sha256", key).update(text).digest("base64url");
  return {
    seal: (plain) => {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
      return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
    },
    open: (sealed) => {
      const [iv = "", tag = "", body = ""] = sealed.split(".");
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(body, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    },
    channelToken: (userId) => `${userId}.${mac(userId)}`,
    userOfChannelToken: (token) => {
      const [userId = "", signature = ""] = token.split(".");
      const expected = Buffer.from(mac(userId));
      const given = Buffer.from(signature);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
      return UserId.safeParse(userId).data;
    },
  };
};
