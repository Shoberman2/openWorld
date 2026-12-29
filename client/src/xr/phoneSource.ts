import type { WorkItem } from '../work/items.ts';

/** What the wrist phone shows: all of the work in the city. It is looked at there, and answered in its own app. */
export interface XrPhoneSource {
  items(): WorkItem[];
}
