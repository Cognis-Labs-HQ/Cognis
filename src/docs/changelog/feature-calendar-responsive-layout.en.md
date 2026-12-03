# Responsive Calendar

**Feature Branch:** feature-calendar-responsive-layout

## Wider Event Composer

New Event and Edit Event use a wider dialog on computers. Start and End, then Status and Recurrence, share rows when there is enough space. Title, Description, Calendar, participants and reminders retain full width. Narrow screens stack the fields in reading order; the dialog scrolls within the viewport and keeps its existing Save, Cancel and unsaved-change protection. All Day stays immediately after End. Date validation, writable-calendar filtering, meeting availability and offline queued changes follow the same contracts.

## Readable Week Headers

Week headings wrap within their day columns and use compact stacked labels based on the calendar panel width, including beside a desktop sidebar.

## Composed Event States

Day all-day and timed rows share their minimum slot height. Compact events keep their tighter spacing. Pending invitations overlay diagonal stripes and reduced opacity on the Busy, Free or Tentative background, with a dashed border; hovering retains both states.

## All-day event dates

All-day events stay on their intended dates across Day, Week, Month, Year and the compact agenda. Day and Week show them above the timed grid, and users can expand crowded previews to reach additional events.

## Calendar grid previews

Dates show their events in an anchored Calendar popup on hover or keyboard focus. Year view week numbers fit on one line.

## Calendar pane scrolling

Calendar controls, all-day events, and timed grids scroll within a single pane in account and shared calendars. The page fits short screens.

## Commits

- [d5003ac](https://github.com/Cognis-Labs-HQ/Cognis/commit/d5003ac877bae38fb0442ab26f42dbf06a37d58a)
- [95ab90b](https://github.com/Cognis-Labs-HQ/Cognis/commit/95ab90bd547dccb67245521453976bb74a320628)
- [7fec891](https://github.com/Cognis-Labs-HQ/Cognis/commit/7fec89118512fe5a2d297c00b0bad1b9a7c3bc9a)
- [b054a6e](https://github.com/Cognis-Labs-HQ/Cognis/commit/b054a6e88c2878e0d82225fdbc97d84a0857c477)
- [d99d829](https://github.com/Cognis-Labs-HQ/Cognis/commit/d99d829c597f3e67e499e9047d6d3fe8736b7b20)
