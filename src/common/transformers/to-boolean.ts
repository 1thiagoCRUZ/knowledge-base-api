import { Transform } from 'class-transformer';

/** Converte "true"/"false" da query string em boolean; qualquer outro valor falha na validação. */
export function ToBoolean() {
  return Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  });
}
