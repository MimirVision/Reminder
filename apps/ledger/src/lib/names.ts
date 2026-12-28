// Names in Norwegian order wherever clients are listed: Æ, Ø and Å after Z, capitals and small letters together, and
// "Butikk 2" before "Butikk 10".
const order = new Intl.Collator('nb', { sensitivity: 'base', numeric: true });

export const compareNames = (a: string, b: string) => order.compare(a, b);
export const byName = (a: { name: string }, b: { name: string }) => order.compare(a.name, b.name);
