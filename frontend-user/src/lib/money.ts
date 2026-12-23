/**
 * The one currency every screen shows, and the one the server stores when an expense names none.
 *
 * The ledger adds amounts up without converting between currencies, so labelling each record with
 * its own currency would put different symbols on figures that are summed together.
 */
export const APP_CURRENCY = "EUR";

const currencyFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: APP_CURRENCY,
});

/** "€", for field labels and in front of inputs. */
export const CURRENCY_SYMBOL =
  currencyFormat.formatToParts(0).find((part) => part.type === "currency")?.value ?? APP_CURRENCY;

/** Rounds to the cent. `|| 0` drops negative zero, which would otherwise print as "-€0.00". */
function toCents(amount: number): number {
  return Math.round(amount * 100) / 100 || 0;
}

/** "€1,350.00", or "-€12.00" for a negative amount. */
export function formatMoney(amount: number): string {
  return currencyFormat.format(toCents(amount));
}

/** "+€12.00", "-€12.00" or "€0.00", for figures whose sign says who owes whom. */
export function formatSignedMoney(amount: number): string {
  return toCents(amount) > 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
}
