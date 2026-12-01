# Changelog

## Unreleased

- Media Bar autoplay: with Media Bar builds that drop their slide timer after loading (the bug the patch in `patches/` fixes), JellyNav recreates the timer as Media Bar intended, so the banner advances on its own again. It keeps Media Bar's rules (no advancing while paused, held, playing a trailer, or hidden) and does nothing when Media Bar keeps its own timer.
- Plugin Pages: pages delivered through the Plugin Pages plugin (`#/userpluginsettings.html?pageUrl=…`), including Jellyfin Enhanced's Requests and Calendar, are now navigable. Selection starts on the page's first control; tabs, filters, buttons, and Jellyfin Enhanced's download, issue and calendar cards are all reachable, and OK opens them.
- Plugin pages move by rows and columns: Left/Right walk a row in order and stop at its ends; Up/Down stay in the same column (a calendar day's events, a request's buttons, the calendar sidebar) and otherwise go to the next row. On the Calendar, Left/Right step between days onto the event closest in height, and Right from the last day reaches the sidebar. The calendar filter chips are now reachable.
- Settings and plugin pages that scroll as a whole now scroll to keep the selection on screen.
- The highlight is a bright edge with a soft glow that hugs the selection, and the selected poster is slightly brighter.
- Rows move in one step: Jellyfin's desktop rows (the ones with scroll buttons) no longer slide, so the highlight lands once instead of jumping ahead and then following the row back.
- Posters that scroll into view appear at once instead of fading in after the move.
- The selected card gets the class `jellynav-selected`, and a page can draw its own highlight instead of the ring by adding `jellynav-own-highlight` to a container (used by the Top 10 rows so the glow sits behind their numbers).
- Snap navigation: rows, the page and the highlight move straight to the next selection with no slide or fade. Jellyfin's own smooth scrolling is turned off while JellyNav runs. (`SLIDE_MS` near the top of the scrolling section brings back a short slide if wanted.)
- Less work per key press: the request-form check runs one page search instead of three.
- Less work while idle: when the selection hasn't moved for a second, the highlight is checked four times a second instead of every frame (about 70% less idle script time, including during video playback with the controls up). Keys, scrolling, resizing and page changes wake it instantly.
- The highlight no longer fades in on long jumps.
- Search: after SEARCH the on-screen keyboard now stays closed. JellyNav's own Enter to Jellyfin was being handled again by JellyNav, which reopened the keyboard and kept the Enter from reaching Jellyfin.
- Search: once the new results appear, the selection moves to the first result. Skipped if you press any key first.
- Search: the highlight no longer jumps back to the search box when results arrive (or when moving up to the header) after the selection has already left it.
- JellyNav marks the page with a `jellynav` class and fires `jellynav:ready` when it starts, so other scripts can switch to a lighter TV mode.
- The sidebar now shows Jellyfin Enhanced's Requests and Calendar links alongside Media and Dashboard (both the built-in sidebar links and the Plugin Pages links), and the remote can reach them.

- `jellynav:reset` accepts `detail.focus` to select a specific element after a page swaps its content.

- Added a `jellynav:reset` event: pages that swap the whole home screen can ask JellyNav to forget each row's remembered card and return the selection to the top.

- Up from the first Home row now moves to the header when no Media Bar banner is visible, instead of staying on the row.
- JellyStream service pages: their billboard buttons (Play, More Info, Back to Home) are reachable with Up from the first row, the same way as the Media Bar.
- Pinned selection everywhere: moving up or down settles the selected row at the same height under the header, and moving left or right keeps the selected card at the row's left edge while the row slides. The first row keeps the Media Bar in view.
- Pages can take over row and card scrolling through `window.JellyStream.navScroll` (used by JellyStream's widening Netflix cards).
- Pinned rows that open their selected card wider (Top 10 expand, JellyStream) now slide straight to the pinned spot instead of overshooting and correcting.
- Pinning uses each card's layout position, so uneven rows (Top 10 rank numbers) and cards mid-animation no longer make the selection land off the card.
- New `jellynav:select` event on `document`, fired just before a row moves to a new card, so scripts can close an open card first. It fires again with `card: null` when the selection leaves the media rows.

## v1 — Initial public release

JellyNav v1 establishes the first stable public release of the project's TV navigation layer for Jellyfin Web.

### Navigation

- Adds consistent D-pad navigation across supported Jellyfin Web surfaces.
- Provides a visible navigation focus that follows the currently selected control or media item.
- Supports Home, media libraries, item details, Search, dialogs, overlays, and playback controls.
- Keeps horizontal media-row movement and vertical page movement predictable for remote use.
- Handles asynchronous Jellyfin page and UI changes without requiring a mouse to recover navigation.
- Uses TV-oriented Back behavior so navigation returns to the appropriate parent area rather than relying only on browser history.

### Remote controls

- D-pad moves through the active interface.
- Enter / OK activates the current selection.
- Back / Escape returns to the previous logical area.
- Holding Enter / OK refreshes Jellyfin Web.
- Holding Back / Escape returns to Home.

### Playback

- Adds D-pad navigation to Jellyfin's player controls.
- Supports playback settings and action sheets such as audio and subtitle selection.
- Supports timeline navigation and remote-friendly scrubbing.
- Supports transient playback actions such as media-segment skip controls.
- Supports Jellyfin's Up Next overlay, including navigation between **Start Now** and **Hide**.
- Preserves navigation as player overlays appear and disappear.

### Jellyfin Web integration

- Details pages enter with a useful primary action selected.
- Search can be operated from a remote-oriented on-screen keyboard workflow.
- Native Jellyfin dialogs and controls participate in the same navigation model.
- Navigation follows Jellyfin's SPA lifecycle as pages are mounted, replaced, or restored.

### Optional integrations

JellyNav can detect and cooperate with several optional Jellyfin Web customizations when they are installed, including:

- JellyMark
- SeerrFin
- Jellyfin Enhanced
- Media Bar
- GlassFin
- Home Screen Sections

These integrations are optional. JellyNav's core navigation does not require them.

### Installation and updates

- Supports direct installation through Jellyfin JavaScript Injector.
- Includes a lightweight loader that can fetch the current stable build from the repository's `main` branch.
- The loader retains the last successfully fetched build as a fallback.

### Project scope

v1 targets **Jellyfin 12 Legacy / TV Web UI** on clients that actually render Jellyfin Web, such as browser, kiosk, webview, Raspberry Pi, and HTPC-style endpoints.

Native Jellyfin clients that do not execute injected Jellyfin Web JavaScript are outside JellyNav's scope.
