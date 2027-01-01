export function range<T>(length: number, create: (index: number) => T) {
  return Array.from({ length }, (_, index) => create(index))
}

/** A row of a list response: 18 values in 5 nested objects and arrays. */
export function createIssue(id: number) {
  return {
    id,
    number: 1000 + id,
    title: `Issue ${id}`,
    state: id % 3 === 0 ? 'closed' : 'open',
    createdAt: '2025-12-01T00:00:00.000Z',
    updatedAt: '2025-12-02T00:00:00.000Z',
    closedAt: null,
    author: {
      id: id % 7,
      login: `user-${id % 7}`,
      avatarUrl: `https://example.com/avatars/${id % 7}.png`,
    },
    labels: [
      { id: id % 5, name: `label-${id % 5}`, color: '#ff0000' },
      { id: 5 + (id % 5), name: `label-${5 + (id % 5)}`, color: '#00ff00' },
    ],
    counts: { comments: id % 11, reactions: id % 13 },
  }
}
