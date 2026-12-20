# LogStream 50K (Lite)

A zero-jank log terminal in vanilla HTML/CSS/JS: 50,000 initial logs plus 25 live logs per second, never more than 60 `.log-row` nodes.

**Live site:** https://shrutika-gawande.github.io/logstream-50k/

**Screenshots / recording:** 

<img width="910" height="886" alt="image" src="https://github.com/user-attachments/assets/d699a72a-7759-429f-adba-ae64ef982ce7" />

> `generator.js` here is a stand-in for the official starter. It exposes `LogGenerator.generate(n)` and `LogGenerator.next()`. If your starter has another shape, change only the `adapt()` function at the top of `script.js`.

## Virtualization approach
- `.viewport` (scrolls) contains `#spacer` whose height is `view.length * ROW_H`, so the scrollbar is exact. Rows have a fixed height (`ROW_H = 22`), so there is no measuring and no drift.
- `#slice` holds a **fixed pool** of row nodes and is positioned with `transform: translateY(start * ROW_H)`.
- `all` holds every log, and `view` holds the logs that pass the level filter. Everything (scroll math, search matches, stats) works on `view`.
- `render()` is batched with `requestAnimationFrame`. Scroll, new logs, filter and search only call `requestRender()`.
- Rows use `textContent` / DOM nodes (`<mark>` for highlights), never `innerHTML`.
- Memory: when `all.length` passes 150,000 the oldest 10,000 are dropped and `view` is rebuilt, keeping the top visible log anchored.

## Question 01
`render()` **reuses a fixed pool** rather than re-creating the slice. Each frame it computes `start = max(0, floor(scrollTop / ROW_H) - OVERSCAN)`, sets the slice transform, then calls `bind(row, start + k)` on pool node `k` (rows past the end are `hidden`). `bind()` skips work if the row already shows the same log, highlight version and current-match state.

Never above 60, even when zoomed out:
1. `ensurePool()` sizes the pool as `min(ceil(clientHeight / ROW_H) + 2*OVERSCAN + 1, HARD_CAP)`, with `HARD_CAP = 60`. Nodes are only created or removed there, not during scroll.
2. `.terminal` has `max-height: calc(var(--row) * 48)`. Zooming out gives more CSS pixels, but the viewport can never be taller than 48 rows, so at most 48 + 2×4 + 1 = 57 rows are needed, below the cap.
3. `#sNodes` shows the live `document.querySelectorAll('.log-row').length`.

## Question 02
**User scroll vs auto-scroll.** Whenever the code scrolls, it goes through `setTop()`, which stores the value in `expectedTop` before writing `scrollTop`. In the `scroll` handler, a position equal to `expectedTop` (within 1.5 px) is ours and is ignored. Any other position that is **higher than the last one** (`t < lastTop`) means the user scrolled up, so `pinned = false` and the "Jump to Latest" button appears. A `wheel` listener (`deltaY < 0`) and ArrowUp/PageUp/Home keys unpin even earlier, before the scroll event. Reaching the bottom again (within 3 px) or pressing Jump to Latest / End re-pins. New logs only grow the spacer and call `setTop(maxTop())` while `pinned` is true.

**Next Match with a level filter.** Search runs over `view`, the already filtered array, and `matches` stores indices into `view`. So `go()` uses `viewIdx = matches[matchPos]` and computes `scrollTop = viewIdx * ROW_H - clientHeight/2 + ROW_H/2` (clamped by `setTop`). Hidden levels do not exist in `view`, so they take no space and the maths stays exact. When the filter changes, `rebuildView()` rebuilds `view`, recomputes `matches` and re-anchors the scroll position to the same log using `lowerBound()` on the log ids.

## Features
Pause/Resume, level toggles, live search with highlighting and `n / total` count, Next/Previous (also Enter / Shift+Enter), optional Regex mode with invalid-regex message, stats bar (Total, Filtered, DOM nodes), Jump to Latest.
