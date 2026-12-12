// Authors separate independent equalities with a comma and explicit TeX spacing.
// Keep compound fractions, argument lists and cases intact.
export function formulaParts(source:string) {
  return source.split(/,\\qquad\b\s*|,\\quad\b\s*/);
}

export function normalizeSymbol(text:string) {
  return text.toLowerCase().replace(/\\(?:mathrm|text|operatorname|mathit)\b/g,'')
    .replace(/τ/g,'tau').replace(/ε/g,'epsilon').replace(/[\s{}_\\^]/g,'');
}
