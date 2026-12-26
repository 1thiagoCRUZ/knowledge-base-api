/** Palavras de pergunta que, sozinhas, trariam qualquer nota longa. */
const FILLER = new Set(
  (
    'and que qual quais como onde quando sobre com para por uma uns umas dos das ' +
    'meu minha meus minhas tenho tem anotei anotado anotação anotações nota notas'
  ).split(' '),
);

/**
 * A busca exige todas as palavras, e uma IA costuma mandar frases inteiras.
 * Esta versão aceita qualquer uma delas ("or" é sintaxe do websearch_to_tsquery).
 * Devolve null se não sobrar o que procurar.
 */
export function anyTermQuery(query: string): string | null {
  const terms = (query.match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (term) => term.length >= 3 && !FILLER.has(term.toLowerCase()),
  );
  const unique = [...new Set(terms)];
  return unique.length ? unique.join(' or ') : null;
}
