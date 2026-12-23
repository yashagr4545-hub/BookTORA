/**
 * Pagination helpers. Query values should already be validated by Zod;
 * these helpers apply safe bounds for internal callers.
 */

export function getPagination(query = {}, { defaultLimit = 12, maxLimit = 100 } = {}) {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);

  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, maxLimit) : defaultLimit;

  return { page, limit, skip: (page - 1) * limit };
}

export function buildMeta({ page, limit, total }) {
  const safeLimit = limit > 0 ? limit : 1;
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  return {
    page,
    limit: safeLimit,
    total: safeTotal,
    totalPages: Math.ceil(safeTotal / safeLimit),
  };
}
