# Two-device test checklist

Run this on Windows and the iPhone with the same Google account and passphrase. Do the steps in order. Write down the first step that does not behave as described, then use Help > Copy diagnostics on Windows and Settings > Advanced and troubleshooting > Copy diagnostics on the iPhone, and send both with the step number.

Use a test notebook named Sync test. Sync on both devices after every step ("Sync now"). Wait until the status shows it finished before checking the other device.

## A. First connection

1. Windows: create the notebook Sync test with a section Notes and three pages A, B, C. Sync.
2. iPhone: sync. Sync test appears with A, B, C in the same order.
3. Sync again on both. Both status displays say nothing changed, and nothing is waiting.

## B. Page tree

4. Windows: make B a subpage of A, then add a subpage under B (three levels). Sync, then sync the iPhone. The iPhone tree shows the same nesting.
5. iPhone: add a subpage under the deepest page, then another, up to four levels below A. Sync both. Windows shows the same.
6. Windows: try a fifth level. It is refused or kept at four, the same as on the iPhone.
7. iPhone: Move up on A. Sync both. The order matches on Windows.
8. Windows: Move out one level on B. Sync both. The iPhone matches.

## C. Edits and conflicts

9. Windows: type "windows line" on page C. Sync both. The text appears on the iPhone.
10. iPhone: edit page A only. Windows: rename page B. Sync both, in either order. Both changes survive and no conflict copy appears.
11. Go offline on the iPhone (airplane mode). Edit page C on the iPhone. Edit page C on Windows differently. Sync Windows, then turn the iPhone online and sync. One version stays and the other appears as a page named "(conflict copy)". Neither is lost.
12. Windows: move page C under A while the iPhone edits C's text before syncing. Sync both. The move and the text edit both survive.

## D. Deletes and recovery

13. Windows: delete page B with its subpages. Sync both. The iPhone no longer shows them.
14. Windows: File > Recently deleted > Restore B. Sync both. B and its subpages return on both devices, at the end of the section.
15. iPhone: delete page A. Settings > Recently deleted > Restore. Sync both. A returns on both.
16. Delete the section Notes on Windows, then restore it from Recently deleted. Sync both. Pages return with their content.

## E. Second Brain

17. Windows: add a task "Test task", a habit and a diary entry. Sync both. They appear on the iPhone.
18. iPhone: add a memory with a photo. Sync both. The photo appears on Windows.
19. Delete the task on the iPhone, restore it from Recently deleted, sync. It returns on Windows.
20. Search for a word from a page, a task and a memory on both devices. Each result opens the right place.

## F. Status, backup and diagnostics

21. Windows: edit a page without syncing. The command bar shows "1 waiting". After sync it clears.
22. iPhone: edit a page. A dot appears on the cloud button. After sync it disappears. Tap the cloud: the sheet shows last sync and result.
23. iPhone: Settings > Backup > Export. Edit something, then Import the file. Nothing is lost and the memory photo is still there.
24. Windows: File > Backup and restore > Back up now. Delete a test page. Restore that backup. Inkloom restarts and the page is back.
25. Copy diagnostics on both devices and confirm no passphrase or note text appears in them.

## G. Updating the iPhone app

26. Upload the new PWA files, open the app, Settings > App > Check for update and reload. The Version line shows the new build.

## H. Offline Burmese and Thai (Windows)

27. Handwriting > Search and training > Offline handwriting training. Choose Thai, set "Thai consonants", goal 3. Write five or six letters three times each. The progress line counts up and the prompt moves on.
28. Write one of those letters and press Test recognition. It reads the letter and shows a number below the Strictness value.
29. Write a letter you have not trained. It says no confident match, or a clearly higher number.
30. Train a few vowels or tone marks. Write a consonant with a mark above it and press Test recognition. The mark follows the consonant in the result.
31. Repeat steps 27 to 30 for Burmese with consonants and a few signs such as ေ ျ ိ. A sign written before its consonant (ေ) ends up after it in the result.
32. Turn Wi-Fi off. Set Handwriting > Recognition engine > Automatic. Write a trained Thai or Burmese letter on a page. It converts using the offline recogniser (the status bar says "Offline (your samples)").
33. Turn Wi-Fi on again. Writing converts with Google handwriting as before.
34. Export samples, delete this language's samples, import the file. The counts return.
35. Training window: press Add my words, type three Thai (or Burmese) words with the known-words box ticked, and save. A starred list appears in the set list, and you can write through it.
36. Leave Learn from what I write on. Write a short trained word, let it convert, and wait 15 seconds without editing. The status bar says it learned letter samples (only when the strokes line up with the letters). The training window counts them under learned automatically.
37. Convert a word, then change its text. Wait 15 seconds. Nothing is learned from that word, and the corrected text is learned as taught handwriting.
38. Remove automatic samples. Your own samples remain.

## I. Undo, pins, drag and waiting status

39. Both: delete a page that has a subpage. A bar or toast with Undo appears. Tap Undo. The page and its subpage return in their old position.
40. Both: move a page down, then Undo. The order returns.
41. Both: Pin a page. It shows in the pinned list (iPhone: top of the drawer; Windows: the ★ button or Ctrl+Shift+P). Open two other pages. The recent list shows them.
42. Both: drag a page above another page. Drag a page right to make it a subpage, then drag it left to move it out. Undo each. Sync and check the other device shows the final order and levels.
43. iPhone: turn on airplane mode and edit a page. The drawer says "1 change saved on this device". Turn it off and sync. The note disappears. Windows: the status bar says "waiting to upload" after an edit and clears after sync.

## J. Page links, weekly review, search

44. Both: on page A write [[Page B]] as text (iPhone: add a text item and open text view with Aa). The link opens page B. Page B lists page A under "Linked from" (iPhone) or in Links and backlinks (Windows).
45. Write [[A page that does not exist]]. Tapping it (iPhone) or Create (Windows) makes the page.
46. iPhone: Second Brain > Journal > Week shows this week's numbers. Save this review as a page. Windows: Second Brain > Weekly review page. The page lists tasks done, habits and links to pages you edited.
47. Both: search for a word that is on a page you did not open today. Edit the page, search again. The new word is found. On iPhone the second search is quick.

## K. Quick capture, calendar alerts, previews

48. iPhone: Settings > Copy capture link, paste it into Safari, add it to the Home Screen. Opening it shows the capture sheet. Add ?text=Hello to the address and the text is filled in.
49. iPhone: edit a task with a date and a time, tap Add an alert to Calendar, choose Calendar. The event has an alert before it.
50. Both: the pinned and recent rows (iPhone) show a small page preview after a moment. On Windows hover a page row to see a preview.
