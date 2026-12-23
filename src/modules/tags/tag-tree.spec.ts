import { buildTagTree } from './tag-tree';

describe('buildTagTree', () => {
  it('agrupa por prefixo e conta notas sem repetir', () => {
    const tree = buildTagTree([
      { id: 1, name: 'estudo/sql', slug: 'estudo/sql', articleIds: [10, 11] },
      {
        id: 2,
        name: 'estudo/python',
        slug: 'estudo/python',
        articleIds: [11, 12],
      },
      { id: 3, name: 'ideias', slug: 'ideias', articleIds: [] },
    ]);

    expect(tree.map((n) => n.path)).toEqual(['estudo', 'ideias']);
    const estudo = tree[0];
    expect(estudo.tagId).toBeNull(); // só existe como prefixo
    expect(estudo.count).toBe(0);
    expect(estudo.total).toBe(3); // 10, 11, 12 (a 11 uma vez só)
    expect(estudo.children.map((c) => c.label)).toEqual(['python', 'sql']);
    expect(estudo.children[1]).toMatchObject({ tagId: 1, count: 2, total: 2 });
  });

  it('uma tag pode ser pai de outra', () => {
    const [pai] = buildTagTree([
      { id: 1, name: 'dev', slug: 'dev', articleIds: [1] },
      { id: 2, name: 'dev/api', slug: 'dev/api', articleIds: [2] },
    ]);
    expect(pai).toMatchObject({ tagId: 1, count: 1, total: 2 });
    expect(pai.children[0]).toMatchObject({ path: 'dev/api', count: 1 });
  });
});
