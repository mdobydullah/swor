/** What to write instead of what was heard. */
export interface Replacement {
  id: string;
  /** The ways it can come out of a speech model. Never empty. */
  heard: string[];
  /** Inserted exactly like this. */
  write: string;
}
