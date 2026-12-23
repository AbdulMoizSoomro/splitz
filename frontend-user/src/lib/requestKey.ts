/**
 * A random key that identifies one request attempt, as 32 hex digits (128 bits).
 *
 * Built on `getRandomValues` because browsers offer `crypto.randomUUID` only on HTTPS and
 * localhost, and the app may also be opened over plain HTTP at a LAN address.
 */
export const newRequestKey = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
