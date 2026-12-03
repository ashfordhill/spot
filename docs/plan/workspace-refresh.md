# Workspace redesign plan

## Objective

Make it easy for a recipient to scan incoming work, inspect the requested proof, and decide whether to run the task. Use the desktop space efficiently and keep those decisions available on a narrow screen.

## Work

1. Replace the display and body fonts across the app, mock, and bundled plugin. Establish common colors for navigation, content, controls, attention, and proof status in the design tokens.
2. Give the workspace labeled navigation and align task, sender, and time in the Inbox. Carry that hierarchy into the Dashboard and Sent views.
3. Apply the same controls and typography to task review, compose, the folder picker, run logs, receipts, and Settings. Keep the recipient's existing actions available by mouse.
4. Update the offline design mock and plugin guidance. Exercise the scripted handoff in Chromium, check desktop and compact layouts, and save live screenshots in the visual record.

## Verification

Use the repository's lint, type checks, unit tests, browser tests, and production build. Check that a recipient can review and pass a task, choose a folder and run it, and that the sender can read its receipt. Compare the compact Inbox, run screen, and Settings with their desktop layouts.
