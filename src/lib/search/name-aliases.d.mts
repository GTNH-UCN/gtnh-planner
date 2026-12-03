export interface SearchNamesResource {
  displayName?: string;
  localizedNames?: Partial<Record<"zh-CN" | "en-US", string>>;
  searchAliases?: string[];
  oreDictionary?: string[];
}

export function resourceSearchNames(resource: SearchNamesResource | undefined): string[];
export function pronunciationTokens(names: Iterable<string>): { pinyin: string[]; initials: string[] };
export function identitySearchText(resource: { id?: string; oreDictionary?: string[] } | undefined): string;
