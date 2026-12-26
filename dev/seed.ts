/**
 * Dados de exemplo, criados pela própria API (assim slugs, wikilinks e
 * agendamentos saem como sairiam de verdade). Roda só quando o db.json é novo.
 */
export const DEV_USER = {
  name: 'Dev',
  email: 'dev@local.test',
  password: 'dev12345',
};

export async function seed(baseUrl: string): Promise<void> {
  let token = '';
  const post = async <T = { id: number }>(path: string, body: object) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`POST ${path}: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as T;
  };

  token = (
    await post<{ access_token: string }>('/auth/login', {
      email: DEV_USER.email,
      password: DEV_USER.password,
    })
  ).access_token;

  const categories: Record<string, number> = {};
  for (const name of ['Banco de Dados', 'Desenvolvimento', 'Design']) {
    categories[name] = (await post('/categories', { name })).id;
  }
  const tags: Record<string, number> = {};
  for (const [name, slug] of [
    ['SQL', 'estudo/sql'],
    ['TypeScript', 'estudo/typescript'],
    ['UX', 'ux'],
  ]) {
    tags[slug] = (await post('/tags', { name, slug })).id;
  }

  const note = (
    title: string,
    category: string,
    tag: string,
    content: string,
    extra: object = {},
  ) =>
    post('/articles', {
      title,
      content,
      categoryId: categories[category],
      tagIds: [tags[tag]],
      ...extra,
    });

  const joins = await note(
    'JOINs no SQL',
    'Banco de Dados',
    'estudo/sql',
    '# JOINs\n\nCombinam linhas de tabelas. Desempenho depende de [[Índices no PostgreSQL]]; a modelagem vem da [[Normalização]].',
    { aliases: ['join'], isPinned: true, isFavorite: true },
  );
  await note(
    'Índices no PostgreSQL',
    'Banco de Dados',
    'estudo/sql',
    '# Índices\n\nB-tree, GIN e GiST. Aceleram leitura e custam escrita. Ajudam nos [[join]].',
  );
  await note(
    'Normalização',
    'Banco de Dados',
    'estudo/sql',
    'Até a 3FN, para eliminar dependências transitivas. Base para [[JOINs no SQL]].',
  );
  await note(
    'Guia de TypeScript',
    'Desenvolvimento',
    'estudo/typescript',
    '`unknown` é melhor que `any`. Ver [[Injeção de dependência no NestJS]].',
    { isFavorite: true },
  );
  await note(
    'Injeção de dependência no NestJS',
    'Desenvolvimento',
    'estudo/typescript',
    'Providers, módulos e escopo. Também uso em [[Testes e2e]] (nota que ainda não existe).',
  );
  await note(
    'Acessibilidade na web',
    'Design',
    'ux',
    'Contraste, foco visível, rótulos e navegação por teclado.',
  );

  await post('/articles/capture', {
    content: 'Ideia: ligar o front na API e testar o grafo com dados reais',
  });
  await post('/daily/today', {});

  await post('/flashcards/bulk', {
    articleId: joins.id,
    cards: [
      {
        front: 'Diferença entre INNER JOIN e LEFT JOIN?',
        back: 'INNER só devolve pares; LEFT mantém todas as linhas da esquerda.',
      },
      {
        front: 'Para que serve um índice GIN?',
        back: 'Arrays, JSONB e busca de texto.',
      },
      {
        front: 'O que a 3FN elimina?',
        back: 'Dependências transitivas.',
      },
    ],
  });

  const plan = await post<{ id: number; topics?: { id: number }[] }>(
    '/study-plans',
    {
      title: 'SQL do zero',
      topics: [
        { title: 'SELECT e filtros', status: 'done', estimatedMinutes: 90 },
        { title: 'JOINs', estimatedMinutes: 120 },
        { title: 'Índices', estimatedMinutes: 120 },
      ],
    },
  );
  await post('/pomodoro/sessions', {
    type: 'focus',
    startedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
    endedAt: new Date().toISOString(),
    plannedSeconds: 1500,
    completed: true,
    ...(plan.topics?.[1] && { topicId: plan.topics[1].id }),
  });
}
