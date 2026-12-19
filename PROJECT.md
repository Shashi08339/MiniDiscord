# MiniDiscord | Real-time collaboration for student teams

## Problem and objective
Student groups often lose decisions and action items in long chat histories. This project keeps discussion, assigned work, votes and key messages in the same password-protected room. A team can review its progress without manually compiling a status report.

## Five-minute demonstration
1. Start with Node 24, npm ci and npm start. Open http://127.0.0.1:5000 in two browser windows. Use a fresh room name in each demonstration.
2. Sign up as Ada and create a room. Sign up as Max in the other window. In the other window try a wrong password and then join as Max. Explain that the room creator moderates.
3. Send “@Max please review the prototype”. React from Max’s window. Pin the message and open Pins in the other window.
4. Add a task called “Review prototype” assigned to Max. Switch it to In progress, then Done. Watch the other window update.
5. Ask “When should we rehearse?” with choices “Monday, Tuesday”. Vote, change one vote and close the poll as Ada.
6. Open Overview. Explain the completion ratio, download the report and show its contents. Leave and rejoin to show saved work.

## Architecture
Browser UI → Socket.IO events → Node.js room handlers → SQLite → room broadcast.
Express serves the web application and handles multipart uploads separately. Files live on disk. Messages store file references.

- rooms stores the room name, random salt and password hash.
- messages stores a unique ID, room key and JSON message state including reactions and pin status.
- items stores a unique ID, room key, type and JSON payload for tasks and polls.
- Online membership and moderator assignment are in memory. The server derives the room from the joined socket. Each accepted workspace change broadcasts a fresh snapshot to that room.

## Design choices and evaluation
SQLite simplifies a single-machine demonstration. Full snapshots simplify synchronization for small rooms but increase traffic as the number of items grows. For larger deployments, use paginated snapshots, incremental events and shared membership storage.

Run npm test with Chrome installed. The automated test uses three independent browser contexts, desktop and phone-sized viewports, and an in-memory database. It exercises room access, messaging, moderation, search, task updates, voting, pinning and report download. Test restart persistence separately with the disk database. No multi-server or load-testing claims are made.

## Limitations and next steps
Registered accounts have unique usernames. Votes are public. Only the creator, assignee or owner can update a task. Members can pin messages. Moderators can remove tasks and polls or close voting. The report contains task states, vote totals and pinned text. It omits passwords and file bytes.

A temporary HTTPS tunnel can serve the isolated friends instance. Keep the host online. Accounts, session records, membership, file metadata and notification history are stored in SQLite. In-app alerts remain available on rejoining. Browser alerts require notification permission and a connected tab.
