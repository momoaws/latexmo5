/** The database lacks a table, column or function because a file of docs/datenbank is not applied yet. */
export const notInDatabase = (error: { code?: string }): boolean =>
  ["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(error.code ?? "");
