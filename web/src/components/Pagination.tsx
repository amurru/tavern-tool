interface PaginationProps {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
  noun?: string;
}

export function Pagination({
  offset,
  limit,
  total,
  onChange,
  noun = "items",
}: PaginationProps) {
  if (total <= limit && offset === 0) {
    return null;
  }
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pagination">
      <button
        className="button button-quiet"
        type="button"
        onClick={() => onChange(Math.max(0, offset - limit))}
        disabled={offset === 0}
      >
        Previous
      </button>
      <span>
        Page {page} of {pages} - {total.toLocaleString("en-US")} {noun}
      </span>
      <button
        className="button button-quiet"
        type="button"
        onClick={() => onChange(offset + limit)}
        disabled={offset + limit >= total}
      >
        Next
      </button>
    </div>
  );
}
