export interface TagRow {
  id: number;
  name: string;
  slug: string;
  /** IDs das notas (fora da lixeira) que usam a tag. */
  articleIds: number[];
}

export interface TagTreeNode {
  /** Nome do nível, ex.: "sql" em "estudo/sql". */
  label: string;
  /** Slug completo até este nível; serve de filtro em `GET /articles?tag=`. */
  path: string;
  /** ID da tag, ou null se o nível só existe como prefixo de outras. */
  tagId: number | null;
  /** Notas marcadas exatamente com esta tag. */
  count: number;
  /** Notas desta tag e de todas as filhas, sem contar a mesma nota duas vezes. */
  total: number;
  children: TagTreeNode[];
}

interface Building {
  node: TagTreeNode;
  ids: Set<number>;
  children: Map<string, Building>;
}

/** Monta a árvore a partir dos slugs `a/b/c`. Filhos ordenados por nome. */
export function buildTagTree(rows: TagRow[]): TagTreeNode[] {
  const roots = new Map<string, Building>();

  for (const row of rows) {
    const parts = row.slug.split('/');
    const nameParts = row.name.split('/').map((part) => part.trim());
    let level = roots;
    let building: Building | undefined;

    parts.forEach((part, index) => {
      const path = parts.slice(0, index + 1).join('/');
      building = level.get(part);
      if (!building) {
        building = {
          node: {
            label: part,
            path,
            tagId: null,
            count: 0,
            total: 0,
            children: [],
          },
          ids: new Set(),
          children: new Map(),
        };
        level.set(part, building);
      }
      // As notas de um nível contam também para os pais dele.
      row.articleIds.forEach((id) => building!.ids.add(id));
      level = building.children;
    });

    if (building) {
      building.node.tagId = row.id;
      building.node.count = row.articleIds.length;
      if (nameParts.length === parts.length) {
        building.node.label =
          nameParts[nameParts.length - 1] || building.node.label;
      }
    }
  }

  const finish = (level: Map<string, Building>): TagTreeNode[] =>
    [...level.values()]
      .map((building) => {
        building.node.total = building.ids.size;
        building.node.children = finish(building.children);
        return building.node;
      })
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));

  return finish(roots);
}
