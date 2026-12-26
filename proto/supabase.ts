const chain: any = new Proxy(() => chain, { get: (_, key) => key === 'then' ? undefined : chain, apply: () => chain });
export const supabase = chain;
