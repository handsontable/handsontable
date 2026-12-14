type Finding = {
  kind: string;
  criteria: string[];
  severity: 'critical' | 'serious' | 'moderate' | 'minor' | 'advisory';
  reason: string;
  selector?: string;
  step?: string;
  measured?: Record<string, unknown>;
};

export function textKey(text: unknown): string;
export function pageFindings(page: object, site: { name: string; home?: boolean }): Finding[];
export function duplicateTitleFindings(page: { id: string; path: string; title: string }, titles: Array<{ id: string; path: string; title: string }>): Finding[];
export function pathKey(href: string, base?: string): string | null;
export function pageKey(path: string, base: string): string | null;
export function linksInMain(html: string, url: string): Set<string> | null;
export function isListingPage(key: string, root: string): boolean;
export function fetchMainLinks(url: string, siteName: string, fetchImpl?: typeof fetch): Promise<Set<string> | false | null>;
export function indexLinks(root: string, read: (key: string) => Promise<Set<string> | false | null>, limit: number): Promise<Set<string> | false | null>;
export function navigationTargets(reference: { url: string; chromeLinks: Array<{ href: string; region?: string; placeholder?: boolean }> }): Set<string>;
export function aliasOf(page: { url: string; canonical?: string | null }, pages: Set<string>, origins?: Iterable<string>): string | null;
export function waysFindings(page: { url?: string; inNavigation: boolean }, site: {
  search: boolean;
  navigation?: Set<string> | null;
  siteMap?: Set<string> | null;
  siteMapPage?: string | null;
  index?: Set<string> | null;
}): Finding[];
export function consistencyFindings(page: object, reference: object, normalizeHref?: (href: string, here: string) => string): Finding[];
