import type { WorkItem } from '../work/items.ts';

/** What the wrist phone shows: the work that Activity lists. It is looked at there, and answered in its own app. */
export interface XrPhoneSource {
  items(): WorkItem[];
}
