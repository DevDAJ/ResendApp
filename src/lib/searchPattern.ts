// Turns user input into a PostgREST `or` filter over subject, sender and body, or null for "no search".
export function searchFilter(query: string): string | null {
  const term = query
    .replace(/[,()"\\%_*:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (term === "") {
    return null;
  }

  return `subject.ilike.%${term}%,from_addr.ilike.%${term}%,text_body.ilike.%${term}%`;
}
