# Inkloom for iPhone (PWA)

The iPhone companion to Inkloom for Windows. Installable web app, no App Store. Reading comes first, with pen editing, a Second Brain and encrypted sync through your own Google Drive. Setup and sync are in SYNC.md.

## Reading mode

The app opens in reading mode. Pen tools are hidden and nothing changes by opening or scrolling pages. Tap the pencil in the top bar to edit.

- Pages open fitted to the screen width (Settings > Open pages at: Fit width or Actual size, which shows text about as large as Windows at 100%).
- Tap the right edge to scroll down a screen and go to the next page at the end. Tap the left edge to go back. Tap the middle to hide or show the bars. Double tap to zoom in or fit.
- Aa switches to a text view that reflows typed and converted text at a size set with A- and A+. It keeps relative sizes, bold, italic, alignment, shading and line gaps. Drawings and unconverted handwriting show only in page view.
- The half-circle button cycles paper, sepia and dark.
- The screen stays awake while reading, where iOS allows it.

Pages are drawn the way Windows draws them: the same fonts per script, wrapping, alignment, line gaps, lists, shading, highlights, tables, shapes, arrows, pressure-sensitive ink, paper styles, and page layout with margins, headers, footers and page numbers. Per-word size, font, colour, highlight, bold, italic, underline and strikethrough show in page view and text view. Sketch-style shapes are drawn clean.

## Notebooks and pages

The notebook list is a tree. Only the notebook you open expands, showing its sections, pages and subpages. Tap a row to open it. Tap the three dots on a notebook, section or page for a bottom sheet of actions (rename, colour, move up or down, delete, new page, new subpage). There are no separate edit and delete boxes.

- + Page adds a page below the current one. + Subpage nests one level under it.
- Subpages nest up to four levels below a page, the same rule as Windows. The list shows guide lines, an expand arrow and a subpage count.
- Make subpage of the page above, and Move out one level, change a page's level.
- Move, Duplicate and Delete act on a page together with its subpages. New names are asked for in a small dialog.
- Pages show a small Windows or iPhone badge for the device that last saved them.

### Undo, pins, recents and drag

- After deleting a page, section, notebook or Second Brain item, or moving a page, a toast with Undo stays for about 6 seconds. Undoing a page delete puts it back in its old position.
- Drag the dotted handle on a page row to reorder it. A line shows where it will land. Move your finger left or right while dragging to change its level. The list scrolls when you drag near its top or bottom edge.
- Page sheet > Pin to top. Pinned pages and the last pages you opened sit at the top of the notebook drawer with a small preview. Pins and recents stay on this phone and are not synced.
- When changes are saved on the phone but not uploaded yet, the drawer says "N changes saved on this device, waiting to upload".

### Page links and weekly review

- Write `[[Page title]]` in text. In text view (Aa) it becomes a link. Tap it to open the page, or to create it when no page has that title. Under the text, "Linked from" lists pages that link here.
- Second Brain > Journal > Week shows the week's tasks, habits, diary, mood, study and pages worked on, with previous and next week. Save this review as a page creates a regular page with links to the pages you worked on.
- The search index is kept on the phone and only rebuilt for pages that changed, so Search opens faster after the first time.

### Quick capture and reminders

- Settings > Quick capture opens the capture sheet. Copy capture link gives an address ending in `?capture=1`. Open it, or add it to the Home Screen, and the capture sheet opens straight away. A link such as `...?capture=1&text=Idea` pre-fills the text, and `&url=https://...` pre-fills the link, so an iOS Shortcut that opens such an address sends text from the Share sheet into Inkloom.
- In a task, Add an alert to Calendar creates a calendar event with an alert (10 minutes before when there is a time, 9:00 for an all-day task) and repeats the task's schedule. iPhone shows it through Calendar. The app itself cannot ring while it is closed, because iPhone gives home-screen web apps no background timers and Inkloom has no server to send pushes.

## Editing

Double-click or press Enter on text, a sticky note or a shape label to open the format bar: font, size, B I U S, text colour, highlight, Clear. Select any word or phrase and change just that part. Ctrl+Enter or Done finishes, Esc cancels. Pasting inside the editor brings in plain text. Changing a whole item from the properties panel overrides per-word settings of the same kind, and applying a Style clears per-word formatting.

Handwriting links: type `[[Page title]]` with the Text tool, since recognition may not type brackets reliably.

## Second Brain

The calendar-check button opens Second Brain. Tabs: Today, Plan, Journal, Brain, Learn. The button shows how many tasks are due. Settings > Start in > Today opens it at launch (the other choices are Reading and Editing).

- Plan: Tasks (dates, times, repeats daily, weekdays, weekly, every 2 weeks, monthly, yearly; finishing a repeating task moves it on), Habits (days, daily check-in, streak, 30 day rate) and Goals (milestones, progress, linked tasks).
- Journal: Diary (mood, energy and text per day, 14 day chart), Memories (photo, text, date, place, optional location; photos are shrunk to 1000 pixels and synced as separate files), Timeline, Places (each opens in Apple Maps, location used only when you tap the button) and Year in review (totals, streaks, mood and energy by month, top habit and tags, brightest day, study days, minutes and cards).
- Brain: Flow, Notes, Graph, Tags, Collections.
  - Flow follows Capture, Organize, Distill, Express. Paste a link or idea, add #tags, a collection and related note, write a summary and key ideas, then create a note page (placed in a Second Brain section of your first notebook, with a [[link]]), add it to today's diary, or copy it.
  - Notes show links out, backlinks with snippets and unlinked mentions. Page text comes from typed or recognised text, so drawn-only pages have nothing to link.
  - Graph shows pages, memories, diary days, tags and, optionally, Flow captures. Tap a dot to highlight its links. Drag to pan, pinch to zoom.
  - Tags come from #tag in text or from a page's note sheet.
- Learn: pick Burmese, Chinese, Thai, English or any language. Add words one at a time or many per line (`word | reading | meaning` or `word = meaning`). Study uses spaced repetition (Again, Hard, Good, Easy, with the next gap shown), due cards first and up to 10 new a day. Listen uses voices installed on the iPhone. Progress shows words learned against your goal, streak, minutes, recall rate and a 12 week heat map. Minutes come from review time plus +5, +10, +20 buttons.
- Everything syncs inside `life.enc` and is read by Windows too.

## Recently deleted and diagnostics

- Deleting a page (with its subpages), section or notebook, or a Second Brain item, keeps a copy for 30 days. Settings > Recently deleted restores it or removes it for good. A restored page goes to the end of its section. Restore a deleted section or notebook first if its parent is gone.
- A memory's photo comes back only if you restore the memory within 30 days.
- Settings > Advanced and troubleshooting > Copy diagnostics copies versions, sync state, counts and recent errors. It never includes your passphrase, sign-in or note text.

## Sync, backup and search

- The cloud button opens the sync status sheet. A dot means changes are waiting.
- Settings > Backup exports and imports a v2 backup with pages, Second Brain data and photos, and shows the last backup date.
- Search covers pages and Second Brain records together.

Details are in SYNC.md.

Known limits: there is no autocomplete after `[[`; thumbnails are drawn only for pinned and recent pages; the Share sheet cannot send directly to Inkloom because iPhone does not support that for home-screen web apps, so use a Shortcut with the capture link.
