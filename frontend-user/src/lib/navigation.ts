/** Whether a menu link covers the current page, including pages below it such as `/groups/5`. */
export function isActivePath(pathname: string, url: string): boolean {
  return pathname === url || (url !== "/" && pathname.startsWith(`${url}/`));
}
