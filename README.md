# AeroType

AeroType is a browser-based typing test with single-player practice, custom text mode, code typing packs, daily challenges, friend lobbies, and public multiplayer races.

## Features

- Time, words, quote, custom text, and daily challenge modes
- Code typing packs for C, C sharp, Java, Python, JavaScript, TypeScript, and SQL
- Multilingual practice packs including hinglish, spanish, french, and german
- Friend lobbies with shared race settings, chat, spectators, rematch flow, and reconnect handling
- Public matchmaking with bot fallback
- Replay preview and ghost racing against your saved best run
- PWA support with offline single-player caching
- Local leaderboard, personal best tracking, and shared daily challenge leaderboard
- Theme switching and custom theme creation

## Tech Stack

- HTML
- CSS
- Vanilla JavaScript
- Express
- Socket.IO

## Local Development

### Requirements

- Node.js 18 or newer

### Install

```bash
npm install
```

### Run

```bash
npm start
```

The app will start on `http://localhost:3000` by default. If that port is busy, the server will try the next available port.

## Project Structure

```text
.
├── app.js
├── index.html
├── multiplayer.js
├── server.js
├── style.css
├── sw.js
├── manifest.webmanifest
├── icons/
└── words.js
```

## SEO and Discoverability

AeroType includes:

- dynamic `robots.txt`
- dynamic `sitemap.xml`
- canonical URL tags
- Open Graph and Twitter metadata
- JSON-LD structured data
- crawlable homepage content under the app interface

The homepage is still the working app first, with descriptive sections added below it so search engines can understand the product without turning the site into a separate marketing shell.

## PWA Support

The app includes:

- `manifest.webmanifest`
- `sw.js`
- install metadata
- offline caching for the main app shell

On supported browsers, users can install AeroType as an app after the site is served from a secure origin such as Railway or another HTTPS host.

## Daily Challenge Storage

The current shared daily challenge leaderboard is stored in a local JSON file:

- `daily-challenge-board.json`

That is fine for local development and small deployments, but for long-term production use it should move to a real database.

## Railway Deployment

Railway is the cleanest deployment path for the current architecture because this project uses:

- an Express server
- Socket.IO multiplayer
- in-memory live lobby state
- file-based shared leaderboard storage

### Basic Railway Steps

1. Push this repository to GitHub.
2. Create a new Railway project from the GitHub repo.
3. Railway will detect `package.json` and run:

```bash
npm start
```

4. After deploy, open the generated Railway domain.
5. Confirm:
   - homepage loads
   - friend lobby creation works
   - public matchmaking works
   - `robots.txt` is reachable
   - `sitemap.xml` is reachable
   - PWA install prompt appears on supported browsers

## Production Notes

For a stronger production setup later, the next backend improvements should be:

- move daily challenge persistence to a database
- add environment-based origin configuration
- add stronger logging and rate limiting
- add durable multiplayer state if horizontal scaling becomes necessary

## License

No license has been added yet.
