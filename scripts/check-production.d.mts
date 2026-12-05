export function parseJsonc(text: string): any;
export function checkConfig(cfg: any): string[];
export function checkSecrets(names: string[]): string[];
export function checkBuckets(o: { privateDevUrl: string; privateDomains: string; mediaDevUrl: string; mediaDomains: string }): string[];
export function checkIllustrations(missing: string[]): string[];
