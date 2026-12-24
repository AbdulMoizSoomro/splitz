/**
 * What the login and register pages hand each other. It travels in the router's state rather than
 * the URL, so a crafted link cannot choose where someone lands after signing in.
 */
export interface AuthRouteState {
  /** Set by the register page, which sends new users to login. */
  registeredAs?: string;
  /** The page that needed an account, to go back to after login. */
  returnTo?: string;
}
