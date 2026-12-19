# MiniDiscord

Use Node.js 24. Run npm ci and npm start, then visit http://127.0.0.1:5000. Run npm test with installed Chrome for a three-account smoke test.

Sign up with a unique username and a password of 12–128 characters. Sign in, create a room and use Alerts → Copy room invite. Send the room password separately. The first creator remains the owner. Only the owner, task author or assignee can update progress. Members can pin messages and vote publicly.

Alerts show recent room activity. Optional browser notifications need permission and a connected background tab. No push service runs after closing the browser. No email recovery is configured.

The Docker deployment expects one instance with a writable /data volume. Back up the SQLite file and uploads together. Secure cookies require HTTPS in production. New files are limited to 10 MB each and the demo caps total uploads at 200. Membership persists after leaving a room. Kicking disconnects the session and does not ban the account.

Legacy rooms created without authentication have no verified owner. Use a new room to get owner permissions. Legacy files are excluded from authenticated downloads. This project does not import MongoDB data.
