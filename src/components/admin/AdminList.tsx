import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/States";
import type { ListQuery, Paged } from "@/services/adminService";

export interface Column<T> { header: string; cell: (row: T) => ReactNode; className?: string }

/** Real, server-paginated admin list with search, one filter, and all states. */
export function AdminList<T extends { id: string }>({
  queryKey, fetcher, columns, searchPlaceholder, filter, fixed = {}, emptyTitle,
}: {
  queryKey: string;
  fetcher: (q: ListQuery) => Promise<Paged<T>>;
  columns: Column<T>[];
  searchPlaceholder: string;
  filter?: { key: "role" | "status"; label: string; options: string[] };
  fixed?: ListQuery;
  emptyTitle: string;
}) {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [filterValue, setFilterValue] = useState("all");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setQ(input.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [input]);

  const query: ListQuery = { ...fixed, page, q, ...(filter && filterValue !== "all" ? { [filter.key]: filterValue } : {}) };
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", queryKey, query], queryFn: () => fetcher(query), placeholderData: keepPreviousData, retry: false,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-4">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={searchPlaceholder} className="pl-9" aria-label={searchPlaceholder} />
        </div>
        {filter && (
          <Select value={filterValue} onValueChange={(v) => { setFilterValue(v); setPage(1); }}>
            <SelectTrigger className="w-44" aria-label={filter.label}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All {filter.label.toLowerCase()}</SelectItem>
              {filter.options.map((o) => <SelectItem key={o} value={o} className="capitalize">{o}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
      {isPending ? (
        <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : isError ? (
        <div className="p-6"><ErrorState body={(error as Error).message} action={<Button variant="outline" onClick={() => void refetch()}>Try again</Button>} /></div>
      ) : data.items.length === 0 ? (
        <div className="p-6"><EmptyState title={emptyTitle} body={q || filterValue !== "all" ? "No results match your search or filter." : "Nothing has been recorded in the database yet."} /></div>
      ) : (
        <div className={isFetching ? "opacity-60 transition-opacity" : ""}>
          <Table>
            <TableHeader><TableRow>{columns.map((c) => <TableHead key={c.header} className={c.className}>{c.header}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{data.items.map((row) => <TableRow key={row.id}>{columns.map((c) => <TableCell key={c.header} className={c.className}>{c.cell(row)}</TableCell>)}</TableRow>)}</TableBody>
          </Table>
        </div>
      )}
      {data && data.total > 0 && (
        <div className="flex items-center justify-between gap-3 border-t p-4 text-sm text-muted-foreground">
          <span>{data.total} total · page {page} of {pages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
