import { useState } from 'react';

/** Pagination state for an API page; never slices an already-paginated response. */
export function useAdminServerPagination<T>(data: T[], initialSize = 12) {
  const [currentPage, setPage] = useState(1);
  const [pageSize, setSize] = useState<number | 'all'>(initialSize);
  const [totalItems, setTotal] = useState(0);
  const size = typeof pageSize === 'number' ? pageSize : initialSize;
  return {
    currentPage, pageSize: size, totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / size)),
    startIndex: (currentPage - 1) * size,
    paginatedData: data,
    setPage, setTotal,
    setPageSize: (value: number | 'all') => { if (value !== 'all') { setSize(value); setPage(1); } },
    resetPage: () => setPage(1),
  };
}
